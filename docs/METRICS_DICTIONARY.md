# Metrics Dictionary & Scoped Exports (Milestone 8)

- **Read-Model Rules**: `getOperationalMetrics` queries `COUNT(DISTINCT b.id)` to prevent allocation/history join multiplication, measures request acceptance from committed `BookingConfirmed` events in `booking_events`, and marks missing telemetry (`search_session_telemetry`) as `UNAVAILABLE` rather than fabricating zero.
- **Category Units**: Booking counts, hotel room-nights, restaurant party sizes, and salon appointments are kept separate.
- **Scoped Exports (`FR-068`)**: `createExportJob` & `downloadExport` record requester, scope, and `cutoff_at`, reauthorize on download, and neutralize spreadsheet formula injection (`sanitizeCsvTextCell`) while preserving signed numeric amounts (`formatCsvNumericCell`).
