import unittest

from app.services.policy_csv import CsvPolicyValidationError, validate_policy_csv_files
from app.services.live_policy import _local_rule_for_case


def csv_bytes(header, rows):
    return ("\ufeff" + header + "\n" + "\n".join(rows) + "\n").encode("utf-8")


def valid_files():
    return {
        "department_directory.csv": csv_bytes(
            "department_id,department_name,service_scope,jurisdiction_type,jurisdiction_mapping,contact_email_demo,contact_channel,mock_webhook_id,is_real_contact,notes",
            ["D001,Public Works,Roads,taluka,Nanded,demo@example.test,email,mock-1,False,Synthetic"],
        ),
        "fields.csv": csv_bytes(
            "field_id,prompt,type,constraint",
            ["nearest_landmark,Nearest landmark,text,"],
        ),
        "grievance_category_master.csv": csv_bytes(
            "category_id,category,subcategory,responsible_department_id,responsible_department,default_assignee,sla_days,sensitive,identity_hiding,default_priority,auto_resolution_allowed,policy_note,required_fields,evidence_mode,escalation_hours",
            ["C001,Roads,Potholes,D001,Public Works,Demo Officer,5,False,False,medium,True,Demo policy,nearest_landmark,before_after,24|12"],
        ),
        "local_rules.csv": csv_bytes(
            "category_id,taluka,department_id,sla_days,require_review",
            ["C001,Nanded,D001,3,True"],
        ),
    }


class PolicyCsvValidationTests(unittest.TestCase):

    def test_local_rule_matches_taluka_inside_full_citizen_address(self):
        snapshot = {"local_rules": [
            {"category_id": "C001", "taluka": "Nanded", "department_id": "D002",
             "sla_days": "3", "require_review": "True"}
        ]}
        match = _local_rule_for_case(
            snapshot, "C001", "Maharashtra, Nanded, Nanded, Nanded, Shivaji Nagar, Bus Stand"
        )
        self.assertIsNotNone(match)
        self.assertEqual(match["department_id"], "D002")

    def test_local_rule_does_not_match_partial_taluka_name(self):
        snapshot = {"local_rules": [
            {"category_id": "C001", "taluka": "Nanded", "department_id": "D002",
             "sla_days": "3", "require_review": "True"}
        ]}
        self.assertIsNone(_local_rule_for_case(snapshot, "C001", "Maharashtra, Nanded Road, Ward 4"))

    def test_valid_four_file_snapshot_is_normalized(self):
        snapshot = validate_policy_csv_files(valid_files(), 2)
        self.assertEqual(snapshot["kind"], "csv_policy_snapshot")
        self.assertEqual(snapshot["version"], 2)
        self.assertEqual(len(snapshot["departments"]), 1)
        self.assertEqual(len(snapshot["categories"]), 1)
        self.assertEqual(len(snapshot["local_rules"]), 1)

    def test_policy_cases_is_rejected(self):
        files = valid_files()
        files["policy_cases.csv"] = b"test_id\nT001\n"
        with self.assertRaises(CsvPolicyValidationError) as caught:
            validate_policy_csv_files(files, 2)
        self.assertTrue(any("policy_cases.csv" in item["message"] for item in caught.exception.errors))

    def test_duplicate_local_rule_is_rejected(self):
        files = valid_files()
        files["local_rules.csv"] = csv_bytes(
            "category_id,taluka,department_id,sla_days,require_review",
            ["C001,Nanded,D001,3,True", "C001,Nanded,D001,4,False"],
        )
        with self.assertRaises(CsvPolicyValidationError) as caught:
            validate_policy_csv_files(files, 2)
        self.assertTrue(any(item["file"] == "local_rules.csv" and "Duplicate key" in item["message"]
                            for item in caught.exception.errors))

    def test_duplicate_csv_headers_are_rejected(self):
        files = valid_files()
        files["fields.csv"] = csv_bytes(
            "field_id,prompt,type,constraint,constraint",
            ["nearest_landmark,Nearest landmark,text,,"],
        )
        with self.assertRaises(CsvPolicyValidationError) as caught:
            validate_policy_csv_files(files, 2)
        self.assertTrue(any(item["file"] == "fields.csv" and "unique" in item["message"]
                            for item in caught.exception.errors))

    def test_extra_values_in_csv_row_are_reported(self):
        files = valid_files()
        files["fields.csv"] = csv_bytes(
            "field_id,prompt,type,constraint",
            ["nearest_landmark,Nearest landmark,text,,unexpected"],
        )
        with self.assertRaises(CsvPolicyValidationError) as caught:
            validate_policy_csv_files(files, 2)
        self.assertTrue(any(item["file"] == "fields.csv" and item["row"] == 2
                            and "more values" in item["message"] for item in caught.exception.errors))


    def test_empty_primary_keys_are_rejected(self):
        files = valid_files()
        files["fields.csv"] = csv_bytes(
            "field_id,prompt,type,constraint",
            [",Nearest landmark,text,"],
        )
        with self.assertRaises(CsvPolicyValidationError) as caught:
            validate_policy_csv_files(files, 2)
        self.assertTrue(any(item["file"] == "fields.csv" and "must not be empty" in item["message"]
                            for item in caught.exception.errors))

    def test_empty_local_rule_taluka_is_rejected(self):
        files = valid_files()
        files["local_rules.csv"] = csv_bytes(
            "category_id,taluka,department_id,sla_days,require_review",
            ["C001,,D001,3,True"],
        )
        with self.assertRaises(CsvPolicyValidationError) as caught:
            validate_policy_csv_files(files, 2)
        self.assertTrue(any(item["file"] == "local_rules.csv" and "taluka must not be empty" in item["message"]
                            for item in caught.exception.errors))

    def test_duplicate_enum_choices_are_rejected(self):
        files = valid_files()
        files["fields.csv"] = csv_bytes(
            "field_id,prompt,type,constraint",
            ["nearest_landmark,Nearest landmark,enum,road|road|park"],
        )
        with self.assertRaises(CsvPolicyValidationError) as caught:
            validate_policy_csv_files(files, 2)
        self.assertTrue(any(item["file"] == "fields.csv" and "choices must be unique" in item["message"]
                            for item in caught.exception.errors))


    def test_empty_department_name_is_rejected(self):
        files = valid_files()
        files["department_directory.csv"] = csv_bytes(
            "department_id,department_name,service_scope,jurisdiction_type,jurisdiction_mapping,contact_email_demo,contact_channel,mock_webhook_id,is_real_contact,notes",
            ["D001,,Roads,taluka,Nanded,demo@example.test,email,mock-1,False,Synthetic"],
        )
        with self.assertRaises(CsvPolicyValidationError) as caught:
            validate_policy_csv_files(files, 2)
        self.assertTrue(any(item["file"] == "department_directory.csv" and "department_name must not be empty" in item["message"]
                            for item in caught.exception.errors))

    def test_duplicate_required_field_ids_are_rejected(self):
        files = valid_files()
        files["grievance_category_master.csv"] = csv_bytes(
            "category_id,category,subcategory,responsible_department_id,responsible_department,default_assignee,sla_days,sensitive,identity_hiding,default_priority,auto_resolution_allowed,policy_note,required_fields",
            ["C001,Roads,Potholes,D001,Public Works,Demo Officer,5,False,False,medium,True,Demo policy,nearest_landmark|nearest_landmark"],
        )
        with self.assertRaises(CsvPolicyValidationError) as caught:
            validate_policy_csv_files(files, 2)
        self.assertTrue(any(item["file"] == "grievance_category_master.csv" and "duplicate field IDs" in item["message"]
                            for item in caught.exception.errors))

    def test_unknown_department_reference_is_rejected(self):
        files = valid_files()
        files["grievance_category_master.csv"] = csv_bytes(
            "category_id,category,subcategory,responsible_department_id,responsible_department,default_assignee,sla_days,sensitive,identity_hiding,default_priority,auto_resolution_allowed,policy_note,required_fields",
            ["C001,Roads,Potholes,D999,Missing,Demo Officer,5,False,False,medium,True,Demo policy,nearest_landmark"],
        )
        with self.assertRaises(CsvPolicyValidationError) as caught:
            validate_policy_csv_files(files, 2)
        self.assertTrue(any(item["file"] == "grievance_category_master.csv"
                            and "does not exist" in item["message"] for item in caught.exception.errors))


if __name__ == "__main__":
    unittest.main()
