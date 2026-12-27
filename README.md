# InsuredMine Assessment

Node.js/Express API for the InsuredMine technical assessment. It uploads insurance CSV/XLSX data into MongoDB (using worker threads), provides policy search/aggregation APIs, monitors CPU usage (restarts on sustained 70%+ usage), and schedules messages for insertion at a specific day/time.

## Setup

### Prerequisites

- Node.js (v18+ recommended; tested with Node v24)
- MongoDB connection URI (local MongoDB or MongoDB Atlas)
- Postman (for testing APIs)

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

Create a `.env` file in the project root:

```env
MONGO_URI=mongodb://localhost:27017/insuredmine
PORT=3001

# Optional (defaults shown)
UPLOAD_DIR=./tmp/uploads
MAX_UPLOAD_MB=50
CPU_THRESHOLD_PCT=70
CPU_SAMPLE_INTERVAL_MS=5000
CPU_TRIGGER_SAMPLES=3
CPU_RESTART_COOLDOWN_MS=60000
UPLOAD_DRAIN_TIMEOUT_MS=30000
HTTP_DRAIN_TIMEOUT_MS=10000
APP_TIMEZONE=Asia/Kolkata
SCHEDULER_POLL_MS=1000
```

Notes:

- `MONGO_URI` is required.
- `PORT` defaults to `5000` if not set.
- `APP_TIMEZONE` is used to interpret scheduled message `day` + `time` (default: `Asia/Kolkata`).

### 3. Run the project

```bash
# Development (auto-restart on file changes)
npm run dev

# Production/start
npm start
```

Server base URL (default example): `http://localhost:3001`

## How it works (brief)

- **Upload API:** accepts `.csv`/`.xlsx`, stores the file temporarily, then processes/parses and upserts records into MongoDB in a background `worker_threads` worker.
- **Collections (separate):** `agents`, `users`, `accounts`, `policy_categories` (LOB), `carriers`, `policies` (plus supporting `upload_jobs`, `scheduled_messages`, `messages`).
- **CPU monitor:** samples process CPU usage; if CPU stays at or above 70% for consecutive samples, the master restarts the app worker.
- **Scheduler:** checks pending scheduled messages and inserts the message into the DB at the scheduled day/time.

## API Endpoints (Task)

Use Postman to test the endpoints below.

### 1) Upload XLSX/CSV into MongoDB (Worker Thread)

**Method & URL (Postman)**

- `POST http://localhost:3001/api/upload`

**Postman setup**

- Body: select `form-data`
- Key: `file` (change type to `File`)
- Value: select the `.csv` or `.xlsx` file (e.g., `DataSheet.csv`)

**Success response (202 Accepted)**

```json
{
  "jobId": "6b3018a0ba6e3edd4c450f01",
  "message": "Upload accepted for processing"
}
```

**Error response (missing file, 400)**

```json
{
  "error": "file is required"
}
```

### 2) Search policy info by username

**Method & URL (Postman)**

- `GET http://localhost:3001/api/policies/search?username=Lura`

**Postman setup**

- Method: `GET`
- Query param: `username` = `Lura` (required)
- Matches user first name (case-insensitive substring match)

**Success response (200 OK)**

```json
{
  "results": [
    {
      "user": {
        "id": "6b3018a7261e7cf94326dc8a",
        "firstname": "Lura Lucca",
        "email": "madler@yahoo.ca",
        "userType": "Active Client"
      },
      "policies": [
        {
          "policy_number": "YEEX9MOIBU7X",
          "policy_start_date": "2018-11-02T00:00:00.000Z",
          "policy_end_date": "2019-11-02T00:00:00.000Z",
          "policy_mode": "12",
          "policy_type": "Single",
          "producer": "Brandie Placencia",
          "premium_amount_written": null,
          "premium_amount": 1180.83,
          "csr": "Tami Ellison",
          "category_name": "Commercial Auto",
          "company_name": "Integon Gen Ins Corp",
          "agent": "Alex Watson",
          "account_name": "Lura Lucca & Owen Dodson"
        }
      ]
    }
  ]
}
```

**Error response (missing username, 400)**

```json
{
  "error": "username is required"
}
```

### 3) Aggregated policy by each user

**Method & URL (Postman)**

- `GET http://localhost:3001/api/analytics/policies-by-user`

**Postman setup**

- Method: `GET`
- No body or params required

**Success response (200 OK)**
Returns an array with one object per user (including users with no policies).

```json
[
  {
    "user": {
      "id": "6b3018a7261e7cf94326dc8a",
      "firstname": "Lura Lucca",
      "email": "madler@yahoo.ca",
      "userType": "Active Client"
    },
    "policyCount": 1,
    "totalPremium": 1180.83,
    "policies": [
      {
        "policy_number": "YEEX9MOIBU7X",
        "policy_start_date": "2018-11-02T00:00:00.000Z",
        "policy_end_date": "2019-11-02T00:00:00.000Z",
        "policy_mode": "12",
        "policy_type": "Single",
        "producer": "Brandie Placencia",
        "premium_amount_written": null,
        "premium_amount": 1180.83,
        "csr": "Tami Ellison",
        "category_name": "Commercial Auto",
        "company_name": "Integon Gen Ins Corp",
        "agent": "Alex Watson",
        "account_name": "Lura Lucca & Owen Dodson"
      }
    ]
  }
]
```

### 4) Schedule a message (insert into DB at day/time)

**Method & URL (Postman)**

- `POST http://localhost:3001/api/scheduled-messages`

**Postman setup**

- Method: `POST`
- Body: select `raw` -> `JSON`
- Body parameters:
  - `message` (string, required)
  - `day` (string, required, format: `YYYY-MM-DD`)
  - `time` (string, required, format: `HH:mm`, 24-hour)

**Example request body (Postman raw JSON)**

```json
{
  "message": "Hello",
  "day": "2026-12-27",
  "time": "15:30"
}
```

**Success response (201 Created)**

```json
{
  "id": "6b30dac956497f496eb4119a",
  "message": "Hello",
  "day": "2026-12-27",
  "time": "15:30",
  "scheduledAt": "2026-12-27T10:00:00.000Z",
  "status": "pending"
}
```

**Error responses (400)**

```json
{
  "error": "message is required"
}
```

```json
{
  "error": "Scheduled time must be in the future"
}
```
