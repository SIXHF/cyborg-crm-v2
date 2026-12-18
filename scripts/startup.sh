#!/bin/sh
# Run database migration on startup, then start the Next.js server
echo "Running database migration..."
node /app/migrate.js
# Build location-filter indexes in the background (can take minutes on 20M rows —
# must not delay server start / healthcheck)
node /app/ensure-indexes.js &
echo "Starting server..."
exec node server.js
