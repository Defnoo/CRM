# Nightly database backup: pg_dump -> S3-compatible storage. See docs/railway.md §5.
# The major version must match the Postgres server (pg_dump refuses newer servers).
FROM postgres:18-alpine
RUN apk add --no-cache rclone
COPY docker/backup/backup.sh /usr/local/bin/backup.sh
RUN chmod 755 /usr/local/bin/backup.sh
USER postgres
ENTRYPOINT []
CMD ["/usr/local/bin/backup.sh"]
