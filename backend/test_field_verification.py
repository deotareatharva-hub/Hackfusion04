import unittest
from datetime import datetime, timezone
from io import BytesIO
from types import SimpleNamespace

from fastapi import HTTPException
from PIL import Image, ImageDraw

from app.services.field_verification import (
    build_field_verification_report,
    build_photo_metadata,
    compare_photo_fingerprints,
    haversine_distance_m,
    has_photo_uploaded_after_request,
    require_human_verification_note,
    unavailable_field_verification,
)


def sample_image(kind="repair"):
    scale = 2.5
    image = Image.new("RGB", (640, 640), "white")
    draw = ImageDraw.Draw(image)
    box = lambda values: tuple(round(value * scale) for value in values)
    if kind == "repair":
        draw.rectangle(box((40, 45, 215, 210)), fill=(40, 110, 170))
        draw.rectangle(box((70, 80, 185, 180)), fill=(225, 180, 70))
        draw.line(box((20, 230, 235, 20)), fill=(10, 30, 60), width=20)
    elif kind == "after":
        draw.rectangle(box((40, 45, 215, 210)), fill=(40, 110, 170))
        draw.rectangle(box((70, 80, 185, 180)), fill=(60, 170, 90))
        draw.line(box((20, 230, 235, 20)), fill=(10, 30, 60), width=20)
    else:
        draw.ellipse(box((35, 35, 220, 220)), fill=(180, 45, 70))
        draw.line(box((20, 20, 235, 235)), fill=(20, 20, 20), width=30)
    buffer = BytesIO()
    image.save(buffer, format="JPEG", quality=92)
    return buffer.getvalue()


def photo_record(photo_type, data, uploaded_at):
    return SimpleNamespace(
        id=1 if photo_type == "before" else 2,
        photo_type=photo_type,
        file_data=data,
        uploaded_at=uploaded_at,
    )


class FieldVerificationTests(unittest.TestCase):
    def test_exact_reused_photo_is_detected(self):
        first = build_photo_metadata(sample_image("repair"))
        second = build_photo_metadata(sample_image("repair"))
        match = compare_photo_fingerprints(
            first["fingerprint"], second["fingerprint"]
        )
        self.assertIsNotNone(match)
        self.assertEqual(match["match_type"], "exact_duplicate")
        self.assertEqual(match["hamming_distance"], 0)

    def test_center_cropped_copy_is_detected(self):
        original = Image.new("RGB", (200, 200), "white")
        draw = ImageDraw.Draw(original)
        for index in range(0, 200, 20):
            draw.rectangle((index, 0, index + 8, 199), fill=(index, 80, 140))
            draw.line((0, index, 199, index), fill=(40, index, 90), width=4)
        cropped = original.crop((36, 36, 164, 164))
        first_buffer, second_buffer = BytesIO(), BytesIO()
        original.save(first_buffer, format="PNG")
        cropped.save(second_buffer, format="PNG")
        first = build_photo_metadata(first_buffer.getvalue())
        second = build_photo_metadata(second_buffer.getvalue())
        match = compare_photo_fingerprints(
            first["fingerprint"], second["fingerprint"]
        )
        self.assertIsNotNone(match)
        self.assertIn(
            match["match_type"],
            {"perceptual_duplicate", "possible_cropped_or_reencoded_copy"},
        )

    def test_unrelated_sample_images_do_not_match(self):
        first = build_photo_metadata(sample_image("repair"))
        second = build_photo_metadata(sample_image("different"))
        self.assertIsNone(compare_photo_fingerprints(
            first["fingerprint"], second["fingerprint"]
        ))

    def test_location_distance_uses_geodesic_meters(self):
        distance = haversine_distance_m(20.0, 75.0, 20.0, 75.01)
        self.assertGreater(distance, 1000)
        self.assertLess(distance, 1200)

    def test_reused_before_after_photo_requires_human_review(self):
        data = sample_image("repair")
        before = photo_record("before", data, datetime(2026, 12, 30, 8, tzinfo=timezone.utc))
        after = photo_record("after", data, datetime(2026, 12, 30, 9, tzinfo=timezone.utc))
        browser_location = {"latitude": 20.0, "longitude": 75.0, "accuracy_m": 12}
        metadata = {
            "before": build_photo_metadata(
                data, browser_location=browser_location, uploaded_at=before.uploaded_at
            ),
            "after": build_photo_metadata(
                data, browser_location=browser_location, uploaded_at=after.uploaded_at
            ),
        }
        grievance = SimpleNamespace(latitude=20.0, longitude=75.0)
        resolution = SimpleNamespace(start_at=before.uploaded_at)
        visual = {
            "status": "completed",
            "visual_change": "not_visible",
            "consistency_with_report": "uncertain",
            "photo_clarity": "clear",
            "what_changed": "No clear visible difference.",
            "uncertainties": [],
        }
        report = build_field_verification_report(
            grievance=grievance,
            resolution=resolution,
            before_photo=before,
            after_photo=after,
            source_attachments=[],
            photo_metadata=metadata,
            visual_assessment=visual,
        )
        codes = {item["code"] for item in report["warnings"]}
        self.assertTrue(report["requires_human_review"])
        self.assertIn("BEFORE_AFTER_PHOTO_REUSE", codes)
        self.assertIn("NO_CLEAR_VISUAL_CHANGE", codes)
        self.assertTrue(report["ai_cannot_prove_completion"])

    def test_reused_photo_after_evidence_request_is_matched_to_same_photo_type_history(self):
        before_bytes = sample_image("repair")
        after_bytes = sample_image("after")
        before = photo_record("before", before_bytes, "2026-12-30T08:00:00+00:00")
        after = photo_record("after", after_bytes, "2026-12-30T09:00:00+00:00")
        before_meta = build_photo_metadata(
            before_bytes,
            browser_location={"latitude": 20.0, "longitude": 75.0, "accuracy_m": 5},
            uploaded_at=before.uploaded_at,
        )
        after_meta = build_photo_metadata(
            after_bytes,
            browser_location={"latitude": 20.0, "longitude": 75.0, "accuracy_m": 5},
            uploaded_at=after.uploaded_at,
        )
        before_meta["exif_captured_at"] = "2026-12-30T08:01:00"
        after_meta["exif_captured_at"] = "2026-12-30T09:01:00"
        report = build_field_verification_report(
            grievance=SimpleNamespace(latitude=20.0, longitude=75.0),
            resolution=SimpleNamespace(start_at=None),
            before_photo=before,
            after_photo=after,
            source_attachments=[],
            photo_metadata={"before": before_meta, "after": after_meta},
            previous_fingerprints=[{
                "photo_type": "after",
                "fingerprint": after_meta["fingerprint"],
            }],
            visual_assessment={
                "status": "completed",
                "visual_change": "visible",
                "consistency_with_report": "consistent",
                "photo_clarity": "clear",
                "what_changed": "A visible change appears in the repair area.",
                "uncertainties": [],
            },
        )
        codes = {item["code"] for item in report["warnings"]}
        self.assertIn("POSSIBLE_PRIOR_PHOTO_REUSE", codes)
        self.assertTrue(report["requires_human_review"])

    def test_location_mismatch_is_a_review_signal_not_a_fraud_decision(self):
        before_bytes = sample_image("repair")
        after_bytes = sample_image("after")
        before = photo_record("before", before_bytes, "2026-12-30T08:00:00+00:00")
        after = photo_record("after", after_bytes, "2026-12-30T09:00:00+00:00")
        metadata = {
            "before": build_photo_metadata(
                before_bytes,
                browser_location={"latitude": 20.0, "longitude": 75.0, "accuracy_m": 5},
                uploaded_at=before.uploaded_at,
            ),
            "after": build_photo_metadata(
                after_bytes,
                browser_location={"latitude": 20.03, "longitude": 75.03, "accuracy_m": 5},
                uploaded_at=after.uploaded_at,
            ),
        }
        for key, capture_time in (("before", "2026-12-30T08:01:00"), ("after", "2026-12-30T09:01:00")):
            metadata[key]["exif_captured_at"] = capture_time
        grievance = SimpleNamespace(latitude=20.0, longitude=75.0)
        report = build_field_verification_report(
            grievance=grievance,
            resolution=SimpleNamespace(start_at=None),
            before_photo=before,
            after_photo=after,
            source_attachments=[],
            photo_metadata=metadata,
            visual_assessment={
                "status": "completed",
                "visual_change": "visible",
                "consistency_with_report": "consistent",
                "photo_clarity": "clear",
                "what_changed": "A visible change appears consistent with the repair description.",
                "uncertainties": [],
            },
        )
        codes = {item["code"] for item in report["warnings"]}
        self.assertIn("PHOTO_LOCATION_MISMATCH", codes)
        self.assertIn("BEFORE_AFTER_LOCATION_MISMATCH", codes)
        self.assertEqual(report["status"], "needs_human_review")
        self.assertTrue(any("not conclusive" in item.lower() or "not prove" in item.lower()
                            for item in report["uncertainties"]))

    def test_plausible_visual_change_is_still_advisory(self):
        before_bytes = sample_image("repair")
        after_bytes = sample_image("after")
        before = photo_record("before", before_bytes, "2026-12-30T08:00:00+00:00")
        after = photo_record("after", after_bytes, "2026-12-30T09:00:00+00:00")
        location = {"latitude": 20.0, "longitude": 75.0, "accuracy_m": 8}
        metadata = {
            "before": build_photo_metadata(
                before_bytes, browser_location=location, uploaded_at=before.uploaded_at
            ),
            "after": build_photo_metadata(
                after_bytes, browser_location=location, uploaded_at=after.uploaded_at
            ),
        }
        metadata["before"]["exif_captured_at"] = "2026-12-30T08:01:00"
        metadata["after"]["exif_captured_at"] = "2026-12-30T09:01:00"
        report = build_field_verification_report(
            grievance=SimpleNamespace(latitude=20.0, longitude=75.0),
            resolution=SimpleNamespace(start_at=None),
            before_photo=before,
            after_photo=after,
            source_attachments=[],
            photo_metadata=metadata,
            visual_assessment={
                "status": "completed",
                "visual_change": "visible",
                "consistency_with_report": "consistent",
                "photo_clarity": "clear",
                "what_changed": "The after photo shows the pipe joint covered and the pavement area cleaner.",
                "uncertainties": [],
            },
        )
        self.assertFalse(report["requires_human_review"])
        self.assertEqual(report["status"], "plausible_change")
        self.assertTrue(report["ai_cannot_prove_completion"])
        self.assertTrue(report["matches"])

    def test_new_photo_upload_is_required_after_department_evidence_request(self):
        request_time = "2026-12-30T10:00:00+00:00"
        old_metadata = {
            "before": {"uploaded_at": "2026-12-30T08:00:00+00:00"},
            "after": {"uploaded_at": "2026-12-30T09:00:00+00:00"},
        }
        new_metadata = {
            **old_metadata,
            "after": {"uploaded_at": "2026-12-30T10:05:00+00:00"},
        }
        self.assertFalse(has_photo_uploaded_after_request(old_metadata, request_time))
        self.assertTrue(has_photo_uploaded_after_request(new_metadata, request_time))
        self.assertFalse(has_photo_uploaded_after_request(new_metadata, None))

    def test_department_admin_must_note_human_review_when_flagged(self):
        grievance = SimpleNamespace(ai_review_data={
            "field_verification": {"requires_human_review": True}
        })
        with self.assertRaises(HTTPException) as raised:
            require_human_verification_note(grievance, "checked")
        self.assertEqual(raised.exception.status_code, 422)
        require_human_verification_note(
            grievance,
            "I inspected both photos and checked the site location.",
        )

    def test_no_flagged_review_does_not_require_an_extra_note(self):
        grievance = SimpleNamespace(ai_review_data={
            "field_verification": {"requires_human_review": False}
        })
        require_human_verification_note(grievance, None)

    def test_unavailable_assessment_defaults_to_human_review(self):
        report = unavailable_field_verification("VISION_PROVIDER_TIMEOUT")
        self.assertTrue(report["requires_human_review"])
        self.assertEqual(report["status"], "needs_human_review")
        self.assertTrue(report["ai_cannot_prove_completion"])


if __name__ == "__main__":
    unittest.main()
