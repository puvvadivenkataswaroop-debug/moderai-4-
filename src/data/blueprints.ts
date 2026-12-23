import type { AwsBlueprint } from '../types/moderation';

export const AWS_BLUEPRINTS: AwsBlueprint[] = [
  {
    id: 'lambda-python',
    title: 'Lambda Moderation Handler',
    fileName: 'lambda_function.py',
    language: 'python',
    service: 'AWS Lambda · Boto3 · Rekognition',
    description:
      'Triggered automatically by Amazon S3 ObjectCreated events. Calls Amazon Rekognition DetectModerationLabels, classifies SAFE / MANUAL_REVIEW / INAPPROPRIATE, writes metadata to DynamoDB, and publishes SNS alerts.',
    content: `import json
import logging
import os
import time
import urllib.parse
from datetime import datetime, timezone
from decimal import Decimal
import boto3
from botocore.exceptions import ClientError

logger = logging.getLogger()
logger.setLevel(logging.INFO)

rekognition = boto3.client("rekognition")
dynamodb = boto3.resource("dynamodb")
sns = boto3.client("sns")
s3 = boto3.client("s3")

TABLE_NAME = os.environ["DYNAMODB_TABLE"]
SNS_TOPIC_ARN = os.environ["SNS_TOPIC_ARN"]
INAPPROPRIATE_THRESHOLD = float(os.environ.get("INAPPROPRIATE_THRESHOLD", "80.0"))
REVIEW_THRESHOLD = float(os.environ.get("REVIEW_THRESHOLD", "50.0"))
QUARANTINE_BUCKET = os.environ.get("QUARANTINE_BUCKET", "")

table = dynamodb.Table(TABLE_NAME)


def classify_labels(labels):
    if not labels:
        return "SAFE", 99.0, 0.0, None

    top = max(labels, key=lambda l: l.get("Confidence", 0.0))
    top_conf = round(float(top["Confidence"]), 2)
    top_name = top["Name"]
    high_risk_parents = {"Explicit Nudity", "Violence", "Visually Disturbing", "Hate Symbols", "Drugs"}

    parent = top.get("ParentName") or top_name
    if top_conf >= INAPPROPRIATE_THRESHOLD and parent in high_risk_parents:
        return "INAPPROPRIATE", top_conf, top_conf, top_name
    if top_conf >= REVIEW_THRESHOLD:
        return "MANUAL_REVIEW", top_conf, round(top_conf * 0.85, 2), top_name
    return "SAFE", round(100.0 - top_conf, 2), round(top_conf * 0.35, 2), None


def lambda_handler(event, context):
    started = time.time()
    results = []

    for record in event.get("Records", []):
        bucket = record["s3"]["bucket"]["name"]
        key = urllib.parse.unquote_plus(record["s3"]["object"]["key"])
        size = record["s3"]["object"].get("size", 0)
        image_id = key.split("/")[-1].rsplit(".", 1)[0]

        logger.info(json.dumps({"event": "moderation_started", "bucket": bucket, "key": key}))

        try:
            response = rekognition.detect_moderation_labels(
                Image={"S3Object": {"Bucket": bucket, "Name": key}},
                MinConfidence=REVIEW_THRESHOLD,
            )
            labels = response.get("ModerationLabels", [])
            classification, max_conf, risk_score, trigger = classify_labels(labels)

            if classification == "INAPPROPRIATE" and QUARANTINE_BUCKET:
                s3.copy_object(
                    Bucket=QUARANTINE_BUCKET,
                    CopySource={"Bucket": bucket, "Key": key},
                    Key=f"quarantine/{key}",
                )

            item = {
                "imageId": image_id,
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "s3Bucket": bucket,
                "s3Key": key,
                "fileSizeBytes": size,
                "classification": classification,
                "maxConfidence": Decimal(str(max_conf)),
                "riskScore": Decimal(str(risk_score)),
                "reviewStatus": "AUTO_CLEARED" if classification == "SAFE" else "PENDING_REVIEW",
                "labels": [
                    {
                        "name": l["Name"],
                        "parentName": l.get("ParentName", "General"),
                        "confidence": Decimal(str(round(l["Confidence"], 2))),
                        "taxonomyLevel": l.get("TaxonomyLevel", 1),
                    }
                    for l in labels
                ],
                "processingTimeMs": int((time.time() - started) * 1000),
            }

            table.put_item(Item=item)

            sns_message_id = None
            if classification in ("INAPPROPRIATE", "MANUAL_REVIEW"):
                alert = sns.publish(
                    TopicArn=SNS_TOPIC_ARN,
                    Subject=f"[MODERAI] {classification} Image Detected: {image_id}",
                    Message=json.dumps({
                        "imageId": image_id,
                        "s3Key": key,
                        "classification": classification,
                        "triggerLabel": trigger,
                        "confidence": max_conf,
                    }),
                )
                sns_message_id = alert.get("MessageId")

            logger.info(json.dumps({
                "event": "moderation_completed",
                "imageId": image_id,
                "classification": classification,
                "snsMessageId": sns_message_id,
            }))
            results.append({"imageId": image_id, "classification": classification})

        except ClientError as exc:
            logger.error(json.dumps({"event": "aws_error", "error": str(exc), "key": key}))
            raise

    return {"statusCode": 200, "body": json.dumps({"processed": results})}
`,
  },
  {
    id: 'dynamodb-schema',
    title: 'DynamoDB Table & GSI Schema',
    fileName: 'dynamodb-schema.json',
    language: 'json',
    service: 'Amazon DynamoDB',
    description:
      'On-demand DynamoDB table definition with Global Secondary Index on classification + timestamp for fast dashboard queue filtering.',
    content: `{
  "TableName": "moderai-moderation-results",
  "BillingMode": "PAY_PER_REQUEST",
  "AttributeDefinitions": [
    { "AttributeName": "imageId", "AttributeType": "S" },
    { "AttributeName": "classification", "AttributeType": "S" },
    { "AttributeName": "timestamp", "AttributeType": "S" }
  ],
  "KeySchema": [
    { "AttributeName": "imageId", "KeyType": "HASH" }
  ],
  "GlobalSecondaryIndexes": [
    {
      "IndexName": "ClassificationTimestampIndex",
      "KeySchema": [
        { "AttributeName": "classification", "KeyType": "HASH" },
        { "AttributeName": "timestamp", "KeyType": "RANGE" }
      ],
      "Projection": { "ProjectionType": "ALL" }
    }
  ],
  "SSESpecification": {
    "Enabled": true,
    "SSEType": "KMS"
  },
  "PointInTimeRecoverySpecification": {
    "PointInTimeRecoveryEnabled": true
  }
}`,
  },
  {
    id: 'iam-policy',
    title: 'IAM Least-Privilege Execution Policy',
    fileName: 'iam-policy.json',
    language: 'json',
    service: 'AWS IAM',
    description:
      'Scoped execution role granting Lambda only the exact S3, Rekognition, DynamoDB, SNS, and CloudWatch permissions required.',
    content: `{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "S3ReadIncomingWriteQuarantine",
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:CopyObject"],
      "Resource": [
        "arn:aws:s3:::moderai-uploads-prod/incoming/*",
        "arn:aws:s3:::moderai-quarantine-prod/quarantine/*"
      ]
    },
    {
      "Sid": "RekognitionModerationOnly",
      "Effect": "Allow",
      "Action": ["rekognition:DetectModerationLabels"],
      "Resource": "*"
    },
    {
      "Sid": "DynamoDBWriteResults",
      "Effect": "Allow",
      "Action": ["dynamodb:PutItem", "dynamodb:GetItem", "dynamodb:UpdateItem", "dynamodb:Query"],
      "Resource": [
        "arn:aws:dynamodb:us-east-1:ACCOUNT_ID:table/moderai-moderation-results",
        "arn:aws:dynamodb:us-east-1:ACCOUNT_ID:table/moderai-moderation-results/index/*"
      ]
    },
    {
      "Sid": "SNSPublishAlerts",
      "Effect": "Allow",
      "Action": ["sns:Publish"],
      "Resource": "arn:aws:sns:us-east-1:ACCOUNT_ID:moderai-flagged-alerts"
    },
    {
      "Sid": "CloudWatchLogs",
      "Effect": "Allow",
      "Action": ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"],
      "Resource": "arn:aws:logs:us-east-1:ACCOUNT_ID:*"
    }
  ]
}`,
  },
  {
    id: 'sam-template',
    title: 'CloudFormation / SAM Deployment',
    fileName: 'template.yaml',
    language: 'yaml',
    service: 'S3 · API Gateway · CloudWatch · SNS',
    description:
      'Complete Infrastructure-as-Code stack wiring Amazon S3 event triggers, Lambda, DynamoDB, API Gateway REST endpoints, SNS topic, and CloudWatch alarms.',
    content: `AWSTemplateFormatVersion: '2010-09-09'
Transform: AWS::Serverless-2016-10-31
Description: MODERAI — Automated Image Moderation Pipeline Using AWS Rekognition

Parameters:
  AlertEmail:
    Type: String
    Description: Email address subscribed to flagged content SNS alerts

Resources:
  UploadsBucket:
    Type: AWS::S3::Bucket
    Properties:
      BucketName: !Sub moderai-uploads-\${AWS::AccountId}-\${AWS::Region}
      PublicAccessBlockConfiguration:
        BlockPublicAcls: true
        BlockPublicPolicy: true
        IgnorePublicAcls: true
        RestrictPublicBuckets: true
      BucketEncryption:
        ServerSideEncryptionConfiguration:
          - ServerSideEncryptionByDefault:
              SSEAlgorithm: AES256

  ResultsTable:
    Type: AWS::DynamoDB::Table
    Properties:
      TableName: moderai-moderation-results
      BillingMode: PAY_PER_REQUEST
      AttributeDefinitions:
        - AttributeName: imageId
          AttributeType: S
        - AttributeName: classification
          AttributeType: S
        - AttributeName: timestamp
          AttributeType: S
      KeySchema:
        - AttributeName: imageId
          KeyType: HASH
      GlobalSecondaryIndexes:
        - IndexName: ClassificationTimestampIndex
          KeySchema:
            - AttributeName: classification
              KeyType: HASH
            - AttributeName: timestamp
              KeyType: RANGE
          Projection:
            ProjectionType: ALL

  FlaggedAlertsTopic:
    Type: AWS::SNS::Topic
    Properties:
      TopicName: moderai-flagged-alerts
      Subscription:
        - Protocol: email
          Endpoint: !Ref AlertEmail

  ModerationFunction:
    Type: AWS::Serverless::Function
    Properties:
      FunctionName: moderai-rekognition-processor
      Runtime: python3.12
      Handler: lambda_function.lambda_handler
      Timeout: 30
      MemorySize: 512
      Environment:
        Variables:
          DYNAMODB_TABLE: !Ref ResultsTable
          SNS_TOPIC_ARN: !Ref FlaggedAlertsTopic
          INAPPROPRIATE_THRESHOLD: '80.0'
          REVIEW_THRESHOLD: '50.0'
      Events:
        S3UploadEvent:
          Type: S3
          Properties:
            Bucket: !Ref UploadsBucket
            Events: s3:ObjectCreated:*
            Filter:
              S3Key:
                Rules:
                  - Name: prefix
                    Value: incoming/

  LambdaErrorAlarm:
    Type: AWS::CloudWatch::Alarm
    Properties:
      AlarmName: moderai-lambda-error-rate
      Namespace: AWS/Lambda
      MetricName: Errors
      Dimensions:
        - Name: FunctionName
          Value: !Ref ModerationFunction
      Statistic: Sum
      Period: 300
      EvaluationPeriods: 1
      Threshold: 3
      ComparisonOperator: GreaterThanOrEqualToThreshold
      AlarmActions:
        - !Ref FlaggedAlertsTopic
`,
  },
  {
    id: 'api-gateway',
    title: 'API Gateway OpenAPI 3.0 Spec',
    fileName: 'openapi.yaml',
    language: 'yaml',
    service: 'Amazon API Gateway',
    description:
      'REST API contract exposing pre-signed S3 upload URLs, moderation records retrieval, and authenticated administrator review actions.',
    content: `openapi: 3.0.3
info:
  title: MODERAI Moderation API
  version: 1.0.0
  description: REST API Gateway endpoints for image upload URLs, moderation results, and admin review actions.
paths:
  /uploads/presign:
    post:
      summary: Generate short-lived Amazon S3 pre-signed PUT URL
      responses:
        '200':
          description: Pre-signed URL returned
  /records:
    get:
      summary: Query moderation results from Amazon DynamoDB
      parameters:
        - name: classification
          in: query
          schema:
            type: string
            enum: [SAFE, MANUAL_REVIEW, INAPPROPRIATE]
      responses:
        '200':
          description: Paginated list of moderation items
  /records/{imageId}/review:
    patch:
      summary: Record administrator review verdict and audit note
      parameters:
        - name: imageId
          in: path
          required: true
          schema:
            type: string
      responses:
        '200':
          description: Review verdict persisted
`,
  },
];
