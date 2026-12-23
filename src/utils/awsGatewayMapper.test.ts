import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AWS_LAMBDA_MAX_BYTES,
  buildAwsModerateRequest,
  DEFAULT_AWS_MODERATE_API_URL,
  formatAwsEndpointHost,
  formatAwsGatewayError,
  mapAwsLambdaModerationResponse,
  normalizeBase64Payload,
  validateAwsGatewayUrl,
} from './awsGatewayMapper';

test('validateAwsGatewayUrl accepts HTTPS public API Gateway endpoints and rejects unsafe hosts', () => {
  assert.equal(validateAwsGatewayUrl(DEFAULT_AWS_MODERATE_API_URL), DEFAULT_AWS_MODERATE_API_URL);
  assert.equal(validateAwsGatewayUrl('http://8pkdxeyxc6.execute-api.ap-southeast-2.amazonaws.com/moderate'), null);
  assert.equal(validateAwsGatewayUrl('https://localhost/moderate'), null);
  assert.equal(validateAwsGatewayUrl('https://127.0.0.1/moderate'), null);
  assert.equal(validateAwsGatewayUrl('https://169.254.169.254/latest/meta-data'), null);
  assert.equal(validateAwsGatewayUrl('not-a-url'), null);
  assert.equal(formatAwsEndpointHost(DEFAULT_AWS_MODERATE_API_URL), '8pkdxeyxc6.execute-api.ap-southeast-2.amazonaws.com/moderate');
});

test('normalizeBase64Payload strips data URI prefixes and whitespace', () => {
  const raw = 'data:image/png;base64,iVBOR w0KG\ngo==';
  assert.equal(normalizeBase64Payload(raw), 'iVBORw0KGgo==');
});

test('buildAwsModerateRequest builds valid Lambda payload and enforces MIME & 4MB limits', () => {
  const valid = buildAwsModerateRequest({
    imageBase64: 'data:image/png;base64,iVBORw0KGgo=',
    mimeType: 'image/png',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.deepEqual(valid.payload, {
      imageBase64: 'iVBORw0KGgo=',
      mimeType: 'image/png',
    });
    assert.equal(valid.byteLength, 8);
  }

  const badMime = buildAwsModerateRequest({
    imageBase64: 'iVBORw0KGgo=',
    mimeType: 'image/gif',
  });
  assert.equal(badMime.ok, false);

  const tooLargeB64 = 'A'.repeat(Math.ceil(((AWS_LAMBDA_MAX_BYTES + 1024) * 4) / 3));
  const oversized = buildAwsModerateRequest({
    imageBase64: tooLargeB64,
    mimeType: 'image/jpeg',
  });
  assert.equal(oversized.ok, false);
});

test('mapAwsLambdaModerationResponse maps SAFE, REVIEW, and UNSAFE and omits modelUsed', () => {
  const safeRes = mapAwsLambdaModerationResponse({
    success: true,
    imageId: '6bc35aa7-d6c8-4dcc-8852-5341ebcdc88f',
    s3Key: 'moderation-uploads/6bc35aa7-d6c8-4dcc-8852-5341ebcdc88f.png',
    moderation: {
      status: 'SAFE',
      reason: 'The image is a solid blue square with no policy concerns.',
      categories: [],
      modelUsed: 'internal-model-name',
    },
  });
  assert.equal(safeRes.ok, true);
  if (safeRes.ok) {
    assert.equal(safeRes.data.classification, 'SAFE');
    assert.equal(safeRes.data.imageId, '6bc35aa7-d6c8-4dcc-8852-5341ebcdc88f');
    assert.equal(safeRes.data.s3Key, 'moderation-uploads/6bc35aa7-d6c8-4dcc-8852-5341ebcdc88f.png');
    assert.equal(JSON.stringify(safeRes.data).includes('internal-model-name'), false);
    assert.equal(safeRes.data.labels[0].severity, 'LOW');
  }

  const reviewRes = mapAwsLambdaModerationResponse({
    success: true,
    moderation: {
      status: 'REVIEW',
      reason: 'Ambiguous prop detected.',
      categories: ['weapons_or_prop'],
    },
  });
  assert.equal(reviewRes.ok, true);
  if (reviewRes.ok) {
    assert.equal(reviewRes.data.classification, 'MANUAL_REVIEW');
    assert.equal(reviewRes.data.labels[0].name, 'Weapons Or Prop');
    assert.equal(reviewRes.data.labels[0].severity, 'MEDIUM');
  }

  const moderateRes = mapAwsLambdaModerationResponse({
    success: true,
    moderation: {
      status: 'MODERATE',
      reason: 'Borderline content needs review.',
      categories: ['suggestive_context'],
    },
  });
  assert.equal(moderateRes.ok, true);
  if (moderateRes.ok) {
    assert.equal(moderateRes.data.classification, 'MANUAL_REVIEW');
    assert.equal(moderateRes.data.labels[0].severity, 'MEDIUM');
  }

  const unsafeRes = mapAwsLambdaModerationResponse({
    success: true,
    moderation: {
      status: 'UNSAFE',
      reason: 'Explicit harmful content found.',
      categories: ['violence'],
    },
  });
  assert.equal(unsafeRes.ok, true);
  if (unsafeRes.ok) {
    assert.equal(unsafeRes.data.classification, 'INAPPROPRIATE');
    assert.equal(unsafeRes.data.labels[0].severity, 'HIGH');
  }

  const failedRes = mapAwsLambdaModerationResponse({
    success: false,
    error: 'Invalid PNG image file.',
  });
  assert.equal(failedRes.ok, false);
  if (!failedRes.ok) {
    assert.equal(failedRes.error, 'Invalid PNG image file.');
  }
});

test('formatAwsGatewayError returns readable errors for timeout and HTTP statuses', () => {
  assert.match(formatAwsGatewayError({ isTimeout: true }), /timed out/i);
  assert.match(formatAwsGatewayError({ status: 404 }), /\/moderate/i);
  assert.equal(
    formatAwsGatewayError({ status: 400, bodyError: 'Only PNG images are supported.' }),
    'Only PNG images are supported.'
  );
  assert.match(formatAwsGatewayError({ status: 503 }), /temporarily unavailable/i);
});
