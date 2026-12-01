import { Buffer } from 'node:buffer';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const envState = vi.hoisted(() => ({
  AWS_REGION: undefined as string | undefined,
  NODE_ENV: undefined as string | undefined,
  S3_BUCKET_NAME: undefined as string | undefined,
  S3_ENDPOINT: undefined as string | undefined,
}));

const awsMocks = vi.hoisted(() => ({
  send: vi.fn(),
  useClient: vi.fn(),
}));

const presignMock = vi.hoisted(() => vi.fn());

const fsMocks = vi.hoisted(() => ({
  mkdir: vi.fn(async () => undefined),
  writeFile: vi.fn(async () => undefined),
}));

vi.mock('@/libs/Env', () => ({ Env: envState }));

vi.mock('@aws-sdk/client-s3', () => {
  class FakeCommand {
    public readonly input: unknown;

    public constructor(input: unknown) {
      this.input = input;
    }
  }

  class FakeS3Client {
    public constructor(config: unknown) {
      awsMocks.useClient(config);
    }

    public async send(command: unknown) {
      return awsMocks.send(command);
    }
  }

  return {
    GetObjectCommand: FakeCommand,
    PutObjectCommand: FakeCommand,
    S3Client: FakeS3Client,
  };
});

vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: presignMock,
}));

vi.mock('node:fs/promises', async importOriginal => ({
  ...(await importOriginal<typeof import('node:fs/promises')>()),
  mkdir: fsMocks.mkdir,
  writeFile: fsMocks.writeFile,
}));

/**
 * Builds a `File` stand-in. Only the members `saveReceipt` reads are provided,
 * and the body stays empty so the size check can be exercised without
 * allocating a real 11 MiB buffer.
 */
const makeReceipt = ({ size, type }: { size: number; type: string }): File =>
  ({
    arrayBuffer: async () => new ArrayBuffer(0),
    name: 'receipt',
    size,
    type,
  }) as unknown as File;

// The S3 client is a lazily created module singleton, so every test loads a
// fresh copy of the module to keep client construction observable.
const loadReceiptStorage = async () => import('./ReceiptStorage');

describe('ReceiptStorage', () => {
  beforeEach(() => {
    vi.resetModules();
    envState.AWS_REGION = undefined;
    envState.NODE_ENV = undefined;
    envState.S3_BUCKET_NAME = undefined;
    envState.S3_ENDPOINT = undefined;
    awsMocks.send.mockReset();
    awsMocks.send.mockResolvedValue({});
    awsMocks.useClient.mockReset();
    presignMock.mockReset();
    presignMock.mockResolvedValue('https://receipts.example/presigned');
    fsMocks.mkdir.mockClear();
    fsMocks.writeFile.mockClear();
  });

  describe('saveReceipt', () => {
    it('rejects a non-image MIME type', async () => {
      envState.S3_BUCKET_NAME = 'receipts-bucket';
      const { saveReceipt } = await loadReceiptStorage();

      await expect(
        saveReceipt(makeReceipt({ size: 1024, type: 'application/pdf' }), 'org_alpha'),
      ).rejects.toThrow('Receipts must be a JPG, PNG, or WebP image.');
      expect(awsMocks.send).not.toHaveBeenCalled();
    });

    it('rejects a file larger than 10 MiB', async () => {
      envState.S3_BUCKET_NAME = 'receipts-bucket';
      const { saveReceipt } = await loadReceiptStorage();

      await expect(
        saveReceipt(
          makeReceipt({ size: 11 * 1024 * 1024, type: 'image/png' }),
          'org_alpha',
        ),
      ).rejects.toThrow('Receipts must be 10 MB or smaller.');
      expect(awsMocks.send).not.toHaveBeenCalled();
    });

    it('uploads under the tenant prefix and returns an s3 reference', async () => {
      envState.S3_BUCKET_NAME = 'receipts-bucket';
      envState.AWS_REGION = 'ap-south-1';
      const { saveReceipt } = await loadReceiptStorage();

      const reference = await saveReceipt(
        makeReceipt({ size: 1024, type: 'image/jpeg' }),
        'org:alpha',
      );

      expect(awsMocks.useClient).toHaveBeenCalledWith({ region: 'ap-south-1' });
      expect(awsMocks.send).toHaveBeenCalledTimes(1);
      expect(awsMocks.send).toHaveBeenCalledWith(
        expect.objectContaining({
          input: {
            Bucket: 'receipts-bucket',
            Key: expect.stringMatching(/^receipts\/org_alpha\/[\da-f-]{36}\.jpg$/),
            Body: expect.any(Buffer),
            ContentType: 'image/jpeg',
          },
        }),
      );
      expect(reference).toMatch(
        /^s3:\/\/receipts-bucket\/receipts\/org_alpha\/[\da-f-]{36}\.jpg$/,
      );
    });

    it('throws in production when no bucket is configured', async () => {
      envState.NODE_ENV = 'production';
      const { saveReceipt } = await loadReceiptStorage();

      await expect(
        saveReceipt(makeReceipt({ size: 1024, type: 'image/webp' }), 'org_alpha'),
      ).rejects.toThrow('S3_BUCKET_NAME');
      expect(awsMocks.send).not.toHaveBeenCalled();
      expect(fsMocks.mkdir).not.toHaveBeenCalled();
      expect(fsMocks.writeFile).not.toHaveBeenCalled();
    });

    it('writes to public/uploads in development when no bucket is configured', async () => {
      envState.NODE_ENV = 'development';
      const { saveReceipt } = await loadReceiptStorage();

      const reference = await saveReceipt(
        makeReceipt({ size: 1024, type: 'image/png' }),
        'org_alpha',
      );

      expect(fsMocks.mkdir).toHaveBeenCalledWith(
        expect.stringContaining(path.join('public', 'uploads', 'receipts', 'org_alpha')),
        { recursive: true },
      );
      expect(fsMocks.writeFile).toHaveBeenCalledTimes(1);
      expect(fsMocks.writeFile).toHaveBeenCalledWith(
        expect.stringMatching(/[\da-f-]{36}\.png$/),
        expect.any(Buffer),
      );
      expect(reference).toMatch(
        /^\/uploads\/receipts\/org_alpha\/[\da-f-]{36}\.png$/,
      );
      expect(awsMocks.send).not.toHaveBeenCalled();
    });
  });

  describe('resolveReceiptUrl', () => {
    it('refuses an s3 key from another organization', async () => {
      envState.S3_BUCKET_NAME = 'receipts-bucket';
      const { resolveReceiptUrl } = await loadReceiptStorage();

      const url = await resolveReceiptUrl(
        's3://receipts-bucket/receipts/org_beta/receipt.jpg',
        'org_alpha',
      );

      expect(url).toBeNull();
      expect(presignMock).not.toHaveBeenCalled();
    });

    it('presigns a URL for the caller own prefix', async () => {
      envState.S3_BUCKET_NAME = 'receipts-bucket';
      const { resolveReceiptUrl } = await loadReceiptStorage();

      const url = await resolveReceiptUrl(
        's3://receipts-bucket/receipts/org_alpha/receipt.jpg',
        'org_alpha',
      );

      expect(url).toBe('https://receipts.example/presigned');
      expect(presignMock).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          input: {
            Bucket: 'receipts-bucket',
            Key: 'receipts/org_alpha/receipt.jpg',
          },
        }),
        { expiresIn: 900 },
      );
    });
  });
});
