const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createCipheriv, createDecipheriv, createHash, randomBytes } = require('node:crypto');
const { pipeline } = require('node:stream/promises');

const root = path.resolve(__dirname, '..');
const snapshot = path.join(root, 'database-backup');
const archiveName = 'latest.dump.aes';
const magic = Buffer.from('POSHAN-BACKUP-1\n');
const nonceLength = 12;
const tagLength = 16;
const headerLength = magic.length + nonceLength;

function requireCheck(condition, message) {
  if (!condition) throw new Error(message);
}

function digest(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

async function fileDigest(file) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function run(program, args, env = process.env) {
  const result = spawnSync(program, args, { env, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  // Child output can include database contents or connection diagnostics.
  requireCheck(result.status === 0, path.basename(program) + ' failed. Exit status: ' + result.status);
  return result.stdout.trim();
}

function connection(expectedDatabase) {
  const inherited = Object.keys(process.env).some((key) =>
    /^(PG|DATABASE_URL$|DIRECT_URL$|SHADOW_DATABASE_URL$)/i.test(key),
  );
  requireCheck(!inherited, 'Clear process-level PostgreSQL and Prisma connection overrides.');
  process.loadEnvFile(path.join(root, '.env'));
  const url = URL.parse(process.env.DATABASE_URL ?? '');
  requireCheck(
    url?.protocol === 'postgresql:' &&
      ['localhost', '127.0.0.1'].includes(url.hostname) &&
      !url.hash && !process.env.DIRECT_URL && !process.env.SHADOW_DATABASE_URL &&
      [...url.searchParams].length <= 1 &&
      (!url.search || url.searchParams.get('schema') === 'public'),
    'Set DATABASE_URL to a local PostgreSQL connection using the public schema.',
  );
  const database = decodeURIComponent(url.pathname.slice(1));
  const role = decodeURIComponent(url.username);
  const port = Number(url.port || '5432');
  requireCheck(
    /^[a-z][a-z0-9_]{0,62}$/.test(database) && !['postgres', 'template0', 'template1'].includes(database) &&
      /^[a-z][a-z0-9_]{0,62}$/.test(role) && port > 0 && port <= 65535 &&
      (!expectedDatabase || database === expectedDatabase) && url.password &&
      !/^replace[-_]/i.test(decodeURIComponent(url.password)) &&
      !/^replace[-_]/i.test(database) && !/^replace[-_]/i.test(role),
    'Check the database name, application role and password in the local configuration.',
  );
  const secret = process.env.JWT_ACCESS_SECRET;
  requireCheck(secret?.length >= 32 && !/^(replace|change)[-_]/i.test(secret),
    'Configure a JWT_ACCESS_SECRET of at least 32 characters in the local .env.');
  return { database, role, port, password: decodeURIComponent(url.password) };
}

function postgres(bin, config) {
  const args = ['-h', '127.0.0.1', '-p', String(config.port), '-U', config.role, '-w', '-d', config.database];
  const env = {
    ...process.env,
    PGPASSWORD: config.password,
    PGCONNECT_TIMEOUT: '5',
  };
  for (const name of Object.keys(env)) {
    if (/^PG/i.test(name) && !['PGPASSWORD', 'PGCONNECT_TIMEOUT'].includes(name)) delete env[name];
  }
  // pg_dump and pg_restore do not need application secrets.
  const pgEnv = Object.fromEntries(Object.entries(env).filter(([name]) =>
    /^(SystemRoot|WINDIR|PATH|TEMP|TMP|PGPASSWORD|PGCONNECT_TIMEOUT)$/i.test(name),
  ));
  const command = (program, options, credentials = pgEnv) => run(path.join(bin, program + '.exe'), options, credentials);
  const query = (sql) => command('psql', [...args, '-XqAt', '-v', 'ON_ERROR_STOP=1', '-c', sql],
    { ...pgEnv, PGOPTIONS: '-c default_transaction_read_only=on' });
  const identity = JSON.parse(query(
    "SELECT json_build_object('database',current_database(),'address',host(inet_server_addr())," +
    "'port',inet_server_port(),'version',current_setting('server_version'),'role',current_user," +
    "'bytes',pg_database_size(current_database()));",
  ));
  requireCheck(
    identity.database === config.database && identity.address === '127.0.0.1' &&
      identity.port === config.port && identity.role === config.role && /^18\./.test(identity.version),
    'PostgreSQL identity did not match the configured local target.',
  );
  return { args, command, identity, query };
}

function verifyMigrations(pg, expectedNames) {
  const migrations = JSON.parse(pg.query(
    'SELECT coalesce(json_agg(json_build_object(\'name\',migration_name,\'checksum\',checksum,' +
    '\'ok\',finished_at IS NOT NULL AND rolled_back_at IS NULL AND applied_steps_count=1) ' +
    'ORDER BY migration_name),\'[]\') FROM public._prisma_migrations;',
  ));
  const base = path.join(root, 'apps', 'api', 'prisma', 'migrations');
  const names = expectedNames ?? fs.readdirSync(base, { withFileTypes: true })
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  requireCheck(JSON.stringify(migrations.map((row) => row.name)) === JSON.stringify(names),
    'Database migration history differs from the expected migration list.');
  for (const row of migrations) {
    requireCheck(/^\d{14}_[a-z0-9_]+$/.test(row.name), 'Unexpected migration name.');
    const sql = fs.readFileSync(path.join(base, row.name, 'migration.sql'), 'utf8');
    const lf = sql.replaceAll('\r\n', '\n');
    requireCheck(row.ok && [sql, lf, lf.replaceAll('\n', '\r\n')].some((text) => digest(text) === row.checksum),
      'Migration status or checksum mismatch for ' + row.name);
  }
  return names;
}

function publicTables(pg) {
  return JSON.parse(pg.query(
    "SELECT coalesce(json_agg(tablename ORDER BY tablename COLLATE \"C\"),'[]') FROM pg_tables WHERE schemaname='public';",
  ));
}

function verifyInventory(pg, archive, tables) {
  const list = pg.command('pg_restore', ['--list', archive]);
  requireCheck(/^;\s+Format: CUSTOM/m.test(list), 'The file is not a PostgreSQL custom archive.');
  const entries = list.split(/\r?\n/);
  for (const table of tables) {
    requireCheck(/^\w+$/.test(table) && ['TABLE', 'TABLE DATA'].every((type) =>
      entries.some((line) => line.includes(' ' + type + ' public ' + table + ' '))),
    'Missing schema or data inventory entry for ' + table);
  }
  return list;
}

function outsideRepository(directory) {
  const resolved = fs.realpathSync(directory);
  const relative = path.relative(fs.realpathSync(root), resolved);
  requireCheck(relative && (relative.startsWith('..' + path.sep) || path.isAbsolute(relative)),
    'Key and plaintext paths must be outside the repository.');
}

function readKey(directory, create) {
  outsideRepository(directory);
  const file = path.join(directory, 'poshan-backup.key');
  if (create && !fs.existsSync(file)) {
    const key = randomBytes(32);
    try { fs.writeFileSync(file, key, { flag: 'wx', mode: 0o600 }); }
    finally { key.fill(0); }
  }
  requireCheck(fs.lstatSync(file).isFile(), 'The key must be a regular file in the protected directory.');
  const key = fs.readFileSync(file);
  requireCheck(key.length === 32, 'Expected a 32-byte binary POSHAN key file.');
  return key;
}

async function encrypt(source, target, key) {
  const nonce = randomBytes(nonceLength);
  const header = Buffer.concat([magic, nonce]);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(header);
  fs.writeFileSync(target, header, { flag: 'wx' });
  await pipeline(fs.createReadStream(source), cipher, fs.createWriteStream(target, { flags: 'a' }));
  fs.appendFileSync(target, cipher.getAuthTag());
}

async function decrypt(source, target, key) {
  const size = fs.statSync(source).size;
  requireCheck(size > headerLength + tagLength, 'Encrypted archive is truncated.');
  const fd = fs.openSync(source, 'r');
  const header = Buffer.alloc(headerLength);
  const tag = Buffer.alloc(tagLength);
  try {
    fs.readSync(fd, header, 0, header.length, 0);
    fs.readSync(fd, tag, 0, tag.length, size - tag.length);
  } finally {
    fs.closeSync(fd);
  }
  requireCheck(header.subarray(0, magic.length).equals(magic), 'Unsupported archive encryption format.');
  const cipher = createDecipheriv('aes-256-gcm', key, header.subarray(magic.length));
  cipher.setAAD(header);
  cipher.setAuthTag(tag);
  await pipeline(
    fs.createReadStream(source, { start: headerLength, end: size - tagLength - 1 }),
    cipher,
    fs.createWriteStream(target, { flags: 'wx' }),
  );
}

function pgIdentityLabel(pg) {
  const { database, address, port, version } = pg.identity;
  return database + ' at ' + address + ':' + port + ' (PostgreSQL ' + version + ')';
}

function assertEmpty(pg) {
  requireCheck(pg.query(
    "SELECT (NOT EXISTS(SELECT FROM pg_namespace WHERE nspname NOT IN ('public','information_schema') AND nspname NOT LIKE 'pg\\_%') " +
    "AND NOT EXISTS(SELECT FROM pg_class WHERE relnamespace='public'::regnamespace) " +
    "AND NOT EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace) " +
    "AND NOT EXISTS(SELECT FROM pg_type WHERE typnamespace='public'::regnamespace) " +
    "AND NOT EXISTS(SELECT FROM pg_extension WHERE extname <> 'plpgsql') " +
    "AND NOT EXISTS(SELECT FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()) " +
    "AND has_schema_privilege('public','CREATE'))::text;",
  ) === 'true', 'Restore requires an empty, writable target database with no other sessions. No changes were made.');
}

function publish(files) {
  fs.mkdirSync(snapshot, { recursive: true });
  const lock = path.join(snapshot, '.publication.lock');
  fs.closeSync(fs.openSync(lock, 'wx'));
  try {
    replaceSnapshotFiles(files);
  } finally {
    fs.unlinkSync(lock);
  }
}

function replaceSnapshotFiles(files) {
  const pending = files.map(([name, source]) => ({
    target: path.join(snapshot, name),
    temp: path.join(snapshot, '.' + name + '.pending'),
    source,
  }));
  requireCheck(pending.every(({ temp }) => !fs.existsSync(temp)), 'An earlier snapshot publication needs inspection.');
  const originals = new Map(pending.filter(({ target }) => fs.existsSync(target))
    .map(({ target }) => [target, fs.readFileSync(target)]));
  const changed = [];
  try {
    for (const { temp, source } of pending) fs.copyFileSync(source, temp, fs.constants.COPYFILE_EXCL);
    for (const { temp, target } of pending) {
      fs.renameSync(temp, target);
      changed.push(target);
    }
  } catch (error) {
    for (const target of changed) {
      if (originals.has(target)) fs.writeFileSync(target, originals.get(target));
      else fs.unlinkSync(target);
    }
    throw error;
  } finally {
    for (const { temp } of pending) fs.rmSync(temp, { force: true });
  }
}

async function backup(pg, work, keyDirectory) {
  outsideRepository(work);
  const migrations = verifyMigrations(pg);
  const tables = publicTables(pg);
  requireCheck(['User', 'MealLog', 'MealLogItem', 'MealWriteOperation', 'Food', 'FoodNutrient',
    'XpEvent', 'CoinLedger', 'CompanionState', 'BuddyInventory', '_prisma_migrations']
    .every((table) => tables.includes(table)), 'Expected application tables are missing.');
  const disk = fs.statfsSync(work, { bigint: true });
  requireCheck(disk.bavail * disk.bsize > BigInt(pg.identity.bytes) * 4n + 1073741824n,
    'Insufficient free space in the protected backup directory.');
  const started = new Date().toISOString();
  const id = 'poshan-' + started.replace(/[:.]/g, '-') + '-' + randomBytes(4).toString('hex');
  const dump = path.join(work, id + '.dump');
  const partial = dump + '.partial';
  const encrypted = path.join(work, id + '.dump.aes');
  const verified = dump + '.verify';
  const metadataPath = encrypted + '.json';
  const checksumPath = encrypted + '.sha256';
  fs.closeSync(fs.openSync(partial, 'wx'));
  pg.command('pg_dump', [...pg.args, '--format=custom', '--file', partial]);
  requireCheck(fs.statSync(partial).size > 0, 'pg_dump returned an empty archive.');
  const inventory = verifyInventory(pg, partial, tables);
  verifyMigrations(pg, migrations);
  requireCheck(JSON.stringify(publicTables(pg)) === JSON.stringify(tables), 'Table inventory changed during backup.');
  fs.renameSync(partial, dump);
  const plainChecksum = await fileDigest(dump);
  fs.writeFileSync(dump + '.inventory.txt', inventory + '\n', { flag: 'wx' });
  fs.writeFileSync(dump + '.sha256', plainChecksum + '  ' + path.basename(dump) + '\n', { flag: 'wx' });
  const key = readKey(keyDirectory, true);
  try {
    await encrypt(dump, encrypted, key);
    await decrypt(encrypted, verified, key);
    requireCheck(await fileDigest(verified) === plainChecksum, 'Authenticated decryption did not reproduce the original archive.');
  } finally {
    key.fill(0);
    fs.rmSync(verified, { force: true });
  }
  const sha256 = await fileDigest(encrypted);
  const metadata = {
    format: 'POSHAN-BACKUP-1',
    encryption: 'AES-256-GCM',
    backupStartedAtUtc: started,
    postgresqlVersion: pg.identity.version,
    sourceCommit: run('git', ['rev-parse', 'HEAD']),
    archive: archiveName,
    encryptedBytes: fs.statSync(encrypted).size,
    sha256,
    migrationCount: migrations.length,
    migrations,
    tables,
  };
  fs.writeFileSync(metadataPath, JSON.stringify(metadata, null, 2) + '\n', { flag: 'wx' });
  fs.writeFileSync(checksumPath, sha256 + '  ' + archiveName + '\n', { flag: 'wx' });
  publish([[archiveName, encrypted], ['latest.sha256', checksumPath], ['latest.json', metadataPath]]);
  console.log('Verified backup for ' + pgIdentityLabel(pg));
  console.log('Protected plaintext archive: ' + dump);
  console.log('Protected recovery key: ' + path.join(keyDirectory, 'poshan-backup.key'));
  console.log('Encrypted archive: ' + metadata.encryptedBytes + ' bytes, SHA-256 ' + sha256);
  console.log(tables.length + ' tables and ' + migrations.length + ' migrations.');
}

async function restore(pg, work, keyDirectory) {
  assertEmpty(pg);
  outsideRepository(work);
  const meta = JSON.parse(fs.readFileSync(path.join(snapshot, 'latest.json'), 'utf8'));
  const encrypted = path.join(snapshot, archiveName);
  const checksum = fs.readFileSync(path.join(snapshot, 'latest.sha256'), 'utf8').trim();
  requireCheck(meta.format === 'POSHAN-BACKUP-1' && meta.archive === archiveName &&
    checksum === meta.sha256 + '  ' + archiveName && fs.statSync(encrypted).size === meta.encryptedBytes &&
    await fileDigest(encrypted) === meta.sha256, 'Encrypted archive metadata or checksum mismatch.');
  const target = path.join(work, 'restore-' + randomBytes(12).toString('hex') + '.dump');
  const key = readKey(keyDirectory, false);
  try {
    await decrypt(encrypted, target, key);
    verifyInventory(pg, target, meta.tables);
    assertEmpty(pg);
    pg.command('pg_restore', [...pg.args, '--single-transaction', '--exit-on-error',
      '--no-owner', '--no-privileges', target]);
    requireCheck(JSON.stringify(publicTables(pg)) === JSON.stringify(meta.tables), 'Restored table inventory differs.');
    verifyMigrations(pg, meta.migrations);
    console.log('Restored and verified ' + meta.tables.length + ' tables and ' + meta.migrationCount +
      ' migrations in ' + pgIdentityLabel(pg) + '.');
  } finally {
    key.fill(0);
    fs.rmSync(target, { force: true });
  }
}

async function main() {
  const [action, bin, work, keyDirectory, expectedDatabase] = process.argv.slice(2);
  requireCheck(['config', 'ready', 'backup', 'restore-check', 'restore'].includes(action), 'Unknown operation.');
  const config = connection(expectedDatabase);
  if (action === 'config') {
    console.log('Local database and JWT configuration format verified.');
    return;
  }
  if (action === 'ready') {
    requireCheck(Number(process.env.API_PORT ?? process.env.PORT ?? 3000) === 3000 &&
      (process.env.APP_URL ?? 'http://localhost:5173') === 'http://localhost:5173',
    'Start-local expects API port 3000 and web origin http://localhost:5173.');
  }
  const pg = postgres(bin, config);
  if (action === 'ready') console.log(pgIdentityLabel(pg) + ': ' + verifyMigrations(pg).length + ' migrations verified.');
  if (action === 'backup') await backup(pg, work, keyDirectory);
  if (action === 'restore-check') {
    assertEmpty(pg);
    console.log('Verified empty local target: ' + pgIdentityLabel(pg));
  }
  if (action === 'restore') await restore(pg, work, keyDirectory);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
