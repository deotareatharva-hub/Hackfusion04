# Live policy and schema updates

System Admin opens **Live Updates**, loads or pastes an update, and applies it. No restart is needed.

The files in `policy_updates/` are samples written for this project, not official challenge data.
`v3.json` is broken on purpose to show rejection.

```json
{"version": 2,
 "departments": [{"department_code": "D021", "name": "Road Inspection Department"}],
 "changes": [{"category_code": "C001", "department_code": "D021", "sla_days": 4,
              "add_fields": [{"key": "nearest_landmark", "label": "Nearest landmark"}]}]}
```

Rules:
- Versions are applied in order. A rejected version may be fixed and resent, or skipped.
- An invalid update changes nothing; the previous rules stay active.
- Re-applying the same update does nothing. Each case has at most one work order.
- Open cases keep their ID and history; deadlines count from the original submission.
- Cases where officer work has started keep their department; deadline and questions still update.
- Road Inspection needs a department admin and officers before it can assign work.

## Demo check
1. Pick an open C001 pothole case filed before this feature was deployed (Public Works, 5 days).
2. As System Admin, open Live Updates, load sample V2 and apply.
3. The result and the case page show Road Inspection, the 4-day deadline and "Nearest landmark".
   (Cases filed through the guided form after deployment already have a landmark, so they are not asked again.)
