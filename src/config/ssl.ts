import * as fs from 'fs';
import * as path from 'path';

export const RDS_CA_PATH = path.join(
  __dirname,
  '..',
  'certs',
  'rds-ca-bundle.pem',
);

/**
 * TLS options for the database connection. The server certificate is always
 * verified against the bundled RDS CA; a missing bundle is a startup error
 * rather than a silent downgrade.
 */
export function getDatabaseSslOptions(
  env: NodeJS.ProcessEnv = process.env,
  caPath: string = RDS_CA_PATH,
): false | { rejectUnauthorized: true; ca: string } {
  if (env.SSL !== 'true') {
    return false;
  }
  const urlSslParams = findUrlSslParams(env.DATABASE_URL);
  if (urlSslParams.length > 0) {
    // pg lets these override the options below, dropping the CA or the check
    throw new Error(
      `SSL=true but DATABASE_URL sets ${urlSslParams.join(', ')}; remove them`,
    );
  }
  if (!fs.existsSync(caPath)) {
    throw new Error(`SSL=true but the CA bundle is missing at ${caPath}`);
  }
  return { rejectUnauthorized: true, ca: fs.readFileSync(caPath).toString() };
}

function findUrlSslParams(databaseUrl: string | undefined): string[] {
  if (!databaseUrl) {
    return [];
  }
  const { searchParams } = new URL(databaseUrl);
  return ['sslmode', 'ssl', 'sslrootcert', 'sslcert', 'sslkey'].filter(
    (param) => searchParams.has(param),
  );
}
