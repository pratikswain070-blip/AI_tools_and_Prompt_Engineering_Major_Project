/**
 * 5 preloaded software descriptions used for "Load Sample Input" and the automated Test Suite.
 */
export const SAMPLE_SOFTWARE_CASES = [
  {
    id: 'sample-pulsequeue',
    softwareName: 'PulseQueue',
    keyFeatures: [
      'Distributed cron and delayed job scheduling across worker nodes',
      'Automatic exponential backoff retries with dead-letter queue inspection',
      'Real-time job throughput and latency metrics via Prometheus endpoint',
      'Web dashboard for pausing queues and replaying failed jobs',
    ],
    technicalDetails:
      'Built with Go 1.22, Redis 7 Streams for job brokerage, and PostgreSQL 16 for persistent job audit history. Exposes REST API on /api/v1/jobs (POST to enqueue, GET /:id for status, POST /:id/retry to replay) secured via HMAC-SHA256 bearer tokens. Prometheus metrics exported on GET /metrics. Requires Redis >= 7.0, PostgreSQL >= 15, and environment variables REDIS_URL, DATABASE_URL, and SIGNING_SECRET.',
    targetAudience: 'Both',
    docFormat: 'README',
    detailLevel: 'Intermediate',
    tone: 'Formal',
  },
  {
    id: 'sample-vaultlite',
    softwareName: 'VaultLite',
    keyFeatures: [
      'Client-side AES-256-GCM encryption before secrets leave the user device',
      'Zero-knowledge team sharing using X25519 key exchange',
      'CLI secret injection into local dev environments (vaultlite run -- npm start)',
      'Time-bound secret sharing links with automatic burn-after-read',
    ],
    technicalDetails:
      'TypeScript CLI (Node.js >= 20) paired with a Rust Axum backend and SQLite storage. Key derivation uses Argon2id (64 MiB memory, 3 iterations). Endpoints: POST /v1/auth/challenge, POST /v1/secrets, GET /v1/secrets/:id, DELETE /v1/secrets/:id. Server never receives plaintext keys or master passwords. Configuration via ~/.vaultlite/config.toml and env VAULTLITE_SERVER_URL.',
    targetAudience: 'Developers',
    docFormat: 'API Reference',
    detailLevel: 'Expert',
    tone: 'Concise',
  },
  {
    id: 'sample-meditrack',
    softwareName: 'MediTrack Portal',
    keyFeatures: [
      'Patient self-service appointment booking and SMS/email reminders',
      'Doctor schedule calendar with 15-minute slot locking to prevent double-booking',
      'HL7 FHIR R4 patient summary export for external clinic interoperability',
      'Role-based access control for Receptionists, Clinicians, and Patients',
    ],
    technicalDetails:
      'React 18 frontend with Python FastAPI backend and PostgreSQL. Uses Twilio for SMS reminders and OAuth2/OIDC for staff login. Key endpoints: GET /fhir/Patient/:id, POST /api/appointments, PATCH /api/appointments/:id/cancel. Requires Python 3.11+, PostgreSQL 15, TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and JWT_PUBLIC_KEY.',
    targetAudience: 'End Users',
    docFormat: 'User Guide',
    detailLevel: 'Beginner',
    tone: 'Friendly',
  },
  {
    id: 'sample-finledger',
    softwareName: 'FinLedger Core',
    keyFeatures: [
      'Immutable double-entry accounting ledger enforcing debit-equals-credit invariants',
      'Idempotent transaction posting using client-supplied Idempotency-Key headers',
      'Multi-currency balances with integer minor-unit arithmetic (no floating-point rounding)',
      'Automated end-of-day trial balance reconciliation webhooks',
    ],
    technicalDetails:
      'Java 21 Spring Boot 3 microservice backed by PostgreSQL serializable transactions and Kafka event streaming (topic: ledger.entries.committed). REST endpoints: POST /v2/accounts, POST /v2/journal-entries, GET /v2/accounts/:id/balance. Requires JDK 21, Kafka 3.6+, and PostgreSQL 16. Configured via application.yml and SPRING_DATASOURCE_URL.',
    targetAudience: 'Developers',
    docFormat: 'Technical Design Doc',
    detailLevel: 'Expert',
    tone: 'Formal',
  },
  {
    id: 'sample-ecogrid',
    softwareName: 'EcoGrid Hub',
    keyFeatures: [
      'Ingests live smart-meter kilowatt readings every 10 seconds over MQTT',
      'Detects household peak-load anomalies and sends mobile push alerts',
      'Daily carbon-intensity tariff recommendations for EV charging',
      'CSV and JSON energy usage export for monthly utility verification',
    ],
    technicalDetails:
      'Python 3.12 ingestion worker subscribing to Eclipse Mosquitto MQTT broker (topic meters/+/telemetry) writing to TimescaleDB. Express.js REST gateway serves GET /api/meters/:id/usage and GET /api/tariffs/optimal. Requires MQTT_BROKER_URL, TIMESCALE_URI, and FCM_SERVER_KEY.',
    targetAudience: 'Both',
    docFormat: 'FAQ Page',
    detailLevel: 'Beginner',
    tone: 'Friendly',
  },
];
