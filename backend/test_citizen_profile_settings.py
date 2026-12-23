import unittest
from types import SimpleNamespace

from fastapi import HTTPException
from pydantic import ValidationError

from app.models.role_profiles import Citizen
from app.routes.auth_routes import CitizenProfileUpdate, update_my_profile


class FakeQuery:
    def __init__(self, profile):
        self.profile = profile

    def filter(self, *_args, **_kwargs):
        return self

    def first(self):
        return self.profile


class FakeDB:
    def __init__(self, profile):
        self.profile = profile
        self.added = []
        self.committed = False
        self.refreshed = []

    def query(self, model):
        if model is not Citizen:
            raise AssertionError("Unexpected profile query.")
        return FakeQuery(self.profile)

    def add(self, item):
        self.added.append(item)
        if isinstance(item, Citizen):
            self.profile = item

    def commit(self):
        self.committed = True

    def rollback(self):
        self.committed = False

    def refresh(self, item):
        self.refreshed.append(item)


class CitizenProfileSettingsTests(unittest.TestCase):
    def setUp(self):
        self.user = SimpleNamespace(
            id=12,
            role="citizen",
            full_name="Old Citizen Name",
            email="citizen@example.com",
            phone=None,
            department_id=None,
        )
        self.profile = SimpleNamespace(
            user_id=12,
            preferred_language="en",
            voice_guidance_enabled=True,
        )
        self.db = FakeDB(self.profile)

    def test_profile_update_saves_name_phone_language_and_voice_guidance(self):
        payload = CitizenProfileUpdate(
            full_name="  Asha Patil  ",
            phone="+919876543210",
            preferred_language="mr",
            voice_guidance_enabled=False,
        )

        result = update_my_profile(payload, self.user, self.db)

        self.assertEqual(self.user.full_name, "Asha Patil")
        self.assertEqual(self.user.phone, "+919876543210")
        self.assertEqual(self.user.email, "citizen@example.com")
        self.assertEqual(self.profile.preferred_language, "mr")
        self.assertFalse(self.profile.voice_guidance_enabled)
        self.assertEqual(result["preferred_language"], "mr")
        self.assertFalse(result["voice_guidance_enabled"])
        self.assertTrue(self.db.committed)

    def test_profile_update_normalizes_phone_spaces_and_hyphens(self):
        payload = CitizenProfileUpdate(
            full_name="Asha Patil",
            phone="+91 98765-43210",
            preferred_language="hi",
            voice_guidance_enabled=True,
        )

        update_my_profile(payload, self.user, self.db)

        self.assertEqual(self.user.phone, "+919876543210")

    def test_profile_update_rejects_invalid_phone(self):
        payload = CitizenProfileUpdate(
            full_name="Asha Patil",
            phone="12345",
            preferred_language="en",
            voice_guidance_enabled=True,
        )
        with self.assertRaises(HTTPException) as raised:
            update_my_profile(payload, self.user, self.db)

        self.assertEqual(raised.exception.status_code, 422)
        self.assertFalse(self.db.committed)

    def test_profile_update_rejects_blank_name(self):
        payload = CitizenProfileUpdate(
            full_name="   ",
            phone=None,
            preferred_language="en",
            voice_guidance_enabled=True,
        )
        with self.assertRaises(HTTPException) as raised:
            update_my_profile(payload, self.user, self.db)

        self.assertEqual(raised.exception.status_code, 422)
        self.assertFalse(self.db.committed)

    def test_only_citizens_can_update_citizen_preferences(self):
        self.user.role = "officer"
        payload = CitizenProfileUpdate(
            full_name="Officer Name",
            phone=None,
            preferred_language="en",
            voice_guidance_enabled=True,
        )
        with self.assertRaises(HTTPException) as raised:
            update_my_profile(payload, self.user, self.db)

        self.assertEqual(raised.exception.status_code, 403)
        self.assertFalse(self.db.committed)

    def test_email_is_not_an_editable_profile_field(self):
        with self.assertRaises(ValidationError):
            CitizenProfileUpdate(
                full_name="Asha Patil",
                email="different@example.com",
                phone=None,
                preferred_language="en",
                voice_guidance_enabled=True,
            )

    def test_only_supported_languages_are_accepted(self):
        with self.assertRaises(ValidationError):
            CitizenProfileUpdate(
                full_name="Asha Patil",
                phone=None,
                preferred_language="fr",
                voice_guidance_enabled=True,
            )


if __name__ == "__main__":
    unittest.main()
