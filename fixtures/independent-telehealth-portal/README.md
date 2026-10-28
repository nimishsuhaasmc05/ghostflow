# Independent Telehealth Portal — Ground Truth Specification

This fixture models an independent telehealth clinical scheduling and consultation system.
It evaluates GhostFlow's static scanner on nested subrouters, TypeScript literal unions, Pydantic Literal types, query parameter templates, and OpenAPI drift.

## Ground Truth Architecture

### Backend Routes (6 routes across 2 subrouters mounted under `/api/v1`):
1. `GET /api/v1/patients` (`routers/patients.py`)
2. `GET /api/v1/patients/{patient_id}` (`routers/patients.py`)
3. `POST /api/v1/patients` (`routers/patients.py`)
4. `POST /api/v1/patients/{patient_id}/archive` (`routers/patients.py`)
5. `POST /api/v1/consultations` (`routers/consultations.py`)
6. `GET /api/v1/providers/directory` (`routers/patients.py`, uncalled backend route)

### Frontend Calls (7 calls + 1 unresolved dynamic call):
1. `GET /api/v1/patients?limit=${limit}` -> Matches Route 1 (Clean match, query stripped)
2. `GET /api/v1/patients/${patientId}` -> Defect: Parameter name mismatch (`API003`)
3. `POST /api/v1/patients` -> Defect: Payload lacks required field `dob` (`API005`)
4. `DELETE /api/v1/patients/${patient_id}` -> Defect: Method mismatch vs POST archive (`API002`)
5. `POST /api/v1/consultations` -> Defect: Type mismatch on `urgency` (`API006`)
6. `POST /api/v1/consultations/${id}/prescriptions` -> Defect: Missing backend route (`API001`)
7. `GET /api/v1/patients/${patient_id}/history` -> Defect: Missing backend route (`API001`)
8. `fetch(dynamicWebRtcUrl)` -> Dynamic unresolved call (Clean, ignored)

### Expected Source Contract Findings:
- Total True Positives: 6
  - `API001` (2 instances): `/prescriptions`, `/history`
  - `API002` (1 instance): DELETE vs POST archive
  - `API003` (1 instance): `patientId` vs `patient_id`
  - `API005` (1 instance): missing `dob`
  - `API006` (1 instance): `urgency` boolean vs Literal
- Clean Valid Scenarios (True Negatives): 4
  - `GET /api/v1/patients` with query parameter
  - Uncalled `GET /api/v1/providers/directory`
  - Unresolved dynamic call `fetch(dynamicWebRtcUrl)`
  - Matching literal enum types on consultation status
