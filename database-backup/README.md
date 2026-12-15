# POSHAN database snapshot

- [latest.dump.aes](latest.dump.aes) is the complete PostgreSQL custom-format archive encrypted with AES-256-GCM and a random 256-bit key held outside Git.
- [latest.sha256](latest.sha256) holds the encrypted archive checksum.
- [latest.json](latest.json) lists the snapshot time, source commit, PostgreSQL version, migrations, and included tables.

Retrieve the binary **poshan-backup.key** through the owner's secure transfer method. Follow [the Windows setup guide](../SETUP.md) to restore into an empty local database. Keep the key, plaintext archive, and credentials outside GitHub.

The encrypted snapshot contains sensitive application data. Older encrypted versions remain in Git history after the latest snapshot is replaced.
