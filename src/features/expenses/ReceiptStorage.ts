import type { S3ClientConfig } from '@aws-sdk/client-s3';
import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Env } from '@/libs/Env';

const allowedReceiptTypes: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const maximumReceiptSize = 10 * 1024 * 1024;

const signedUrlLifetimeSeconds = 15 * 60;

const s3Prefix = 's3://';

// Legacy references written before the move to S3. They cannot be served any
// more, so they are recognised only to answer "no receipt" instead of handing a
// dead URI to the browser.
const legacyGcsPrefix = 'gs://';

// Credentials come from the AWS credential chain, never from this module: the
// EC2 instance profile in production, and the developer's AWS CLI/SSO login
// locally. No key file is stored in the app.
let s3Client: S3Client | undefined;

/**
 * Builds the client configuration from the environment.
 *
 * `region` is omitted when `AWS_REGION` is unset so the SDK falls back to its
 * own default chain (profile, `AWS_DEFAULT_REGION`, instance metadata).
 * `S3_ENDPOINT` points at a local S3 emulator, which is addressed by path
 * rather than by virtual host.
 * @returns The SDK client configuration.
 */
const getS3ClientConfig = (): S3ClientConfig => {
  const config: S3ClientConfig = {};

  if (Env.AWS_REGION) {
    config.region = Env.AWS_REGION;
  }

  if (Env.S3_ENDPOINT) {
    config.endpoint = Env.S3_ENDPOINT;
    config.forcePathStyle = true;
  }

  return config;
};

const getS3Client = () => {
  s3Client ??= new S3Client(getS3ClientConfig());

  return s3Client;
};

const toSafeOrganizationId = (organizationId: string) =>
  organizationId.replace(/[^\w-]/g, '_');

const validateReceipt = (receipt: File): string => {
  const extension = allowedReceiptTypes[receipt.type];

  if (!extension) {
    throw new Error('Receipts must be a JPG, PNG, or WebP image.');
  }

  if (receipt.size > maximumReceiptSize) {
    throw new Error('Receipts must be 10 MB or smaller.');
  }

  return extension;
};

/**
 * Stores a receipt and returns the value to persist in `expense.receipt_url`.
 *
 * The object key is `receipts/<organizationId>/<uuid>.<ext>`. That prefix is
 * the tenant invariant of this module: every object belongs to exactly one
 * organization, and the same prefix is re-checked when the receipt is read
 * back. The organization ID comes from the authenticated server session
 * (`getExpenseTenant()`), never from form input.
 *
 * With `S3_BUCKET_NAME` set, the file goes to a private S3 bucket and an
 * `s3://` reference is returned. Without it, development writes to
 * `public/uploads`; in production the upload fails closed instead, because that
 * directory is ephemeral and publicly served.
 * @param receipt The uploaded image.
 * @param organizationId The active organization from `getExpenseTenant()`.
 * @returns The stored receipt reference.
 */
export const saveReceipt = async (
  receipt: File,
  organizationId: string,
): Promise<string> => {
  const extension = validateReceipt(receipt);
  const bucketName = Env.S3_BUCKET_NAME;

  if (!bucketName && Env.NODE_ENV === 'production') {
    throw new Error(
      'Receipt storage is not configured: S3_BUCKET_NAME must be set in production.',
    );
  }

  const safeOrganizationId = toSafeOrganizationId(organizationId);
  const filename = `${randomUUID()}.${extension}`;
  const contents = Buffer.from(await receipt.arrayBuffer());

  if (bucketName) {
    const objectKey = `receipts/${safeOrganizationId}/${filename}`;

    await getS3Client().send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: objectKey,
        Body: contents,
        ContentType: receipt.type,
      }),
    );

    return `${s3Prefix}${bucketName}/${objectKey}`;
  }

  const receiptDirectory = path.join(
    process.cwd(),
    'public',
    'uploads',
    'receipts',
    safeOrganizationId,
  );

  await mkdir(receiptDirectory, { recursive: true });
  await writeFile(path.join(receiptDirectory, filename), contents);

  return `/uploads/receipts/${safeOrganizationId}/${filename}`;
};

/**
 * Turns a stored receipt reference into a URL the browser can open.
 *
 * S3 receipts live in a private bucket, so a Presigned GET URL is issued rather
 * than exposing the object. The signature expires because it is a bearer token:
 * whoever holds it can read the object without a session, so the window is kept
 * to 15 minutes — long enough for the page and its images to load, short enough
 * that a leaked URL soon stops working.
 *
 * As defense in depth, an `s3://` reference outside the current organization's
 * prefix is refused even though the row was already fetched with a tenant-scoped
 * query. A stale row, a bug, or a future query rewrite must not turn into a
 * cross-tenant read.
 * @param receiptUrl The value stored in `expense.receipt_url`.
 * @param organizationId The active organization from `getExpenseTenant()`.
 * @returns A viewable URL, or `null` when the receipt cannot be shown.
 */
export const resolveReceiptUrl = async (
  receiptUrl: string,
  organizationId: string,
): Promise<string | null> => {
  if (!receiptUrl.startsWith(s3Prefix)) {
    // Legacy Cloud Storage references are returned as `null`, not passed
    // through: the objects were never copied out of GCS, the runtime no longer
    // holds a GCP credential, and a raw `gs://` string would render as a broken
    // link. Rows are expected to be backfilled to `s3://` separately.
    if (receiptUrl.startsWith(legacyGcsPrefix)) {
      return null;
    }

    // Anything else is a legacy local-disk path, already a browser URL.
    return receiptUrl;
  }

  const [bucketName, ...objectParts] = receiptUrl
    .slice(s3Prefix.length)
    .split('/');
  const objectKey = objectParts.join('/');
  const tenantPrefix = `receipts/${toSafeOrganizationId(organizationId)}/`;

  if (!bucketName || !objectKey.startsWith(tenantPrefix)) {
    return null;
  }

  return getSignedUrl(
    getS3Client(),
    new GetObjectCommand({ Bucket: bucketName, Key: objectKey }),
    { expiresIn: signedUrlLifetimeSeconds },
  );
};
