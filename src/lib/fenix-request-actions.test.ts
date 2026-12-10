import test from 'node:test';
import { registerCertificateExpiryTests } from '../../server/certificate-expiry.test.ts';

registerCertificateExpiryTests(test);
