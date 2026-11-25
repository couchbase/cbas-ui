/*
Copyright 2017-Present Couchbase, Inc.

Use of this software is governed by the Business Source License included in
the file licenses/BSL-Couchbase.txt.  As of the Change Date specified in that
file, in accordance with the Business Source License, use of this software will
be governed by the Apache License, Version 2.0, included in the file
licenses/APL2.txt.
*/

import angular from "angular";

export default 'cwConstantsService';

angular
  .module('cwConstantsService', [])
  .factory('cwConstantsService', getCwConstantsService);



//
// the cwConstantsService contains a number of constants used by the query workbench, such as
// queries, URL prefixes, etc. This version is defined for the regular query workbench inside
// the Couchbase admin UI, a different version will be defined for CBAS, and for the stand-alone
// version
//



function getCwConstantsService() {

  var cwConstantsService = {};

  // do we automatically run queries if the user clicks enter after a semicolon?
  cwConstantsService.autoExecuteQueryOnEnter = true;

  // don't allow multiple queries to run at once
  cwConstantsService.forbidMultipleQueries = false;

  // URL to use for running queries
  cwConstantsService.queryURL = "../_p/cbas/api/v1/request";

  // URL to use to cancel or get running queries
  cwConstantsService.activeRequestsURL = "../_p/cbas/api/v1/active_requests";

  // URL to use to get completed queries
  cwConstantsService.completedRequestsURL = "../_p/cbas/api/v1/completed_requests";

  // URL to use to get open queries
  cwConstantsService.openRequestsURL = "../_p/cbas/api/v1/open_requests";

  // URL to get user visible buckets
  cwConstantsService.clusterBucketsURL = "../pools/default/buckets";

  // URL to use to get the analytics stats
  // TODO switch back to ../_p/cbas/analytics/status/ingestion
  cwConstantsService.analyticsStatsURL = "../_p/cbas/api/v1/status/ingestion";

  // URL to use to get AWS supported regions
  cwConstantsService.awsRegionsURL = "../_p/cbas/api/v1/link/enum/s3/region";

  // Base of the grantee-scoped RBAC purge: DELETE <base>/<domain>/<grantee>/<uuid>.
  // The grantee rides in path segments rather than parameters because neither
  // alternative survives the trip - a DELETE's query string is discarded before
  // the servlet sees it, and ns_server's proxy claims `uuid` for its own
  // cluster-uuid guard. DELETE of the base itself purges the whole instance,
  // which is not something this UI ever asks for.
  cwConstantsService.rbacPurgeURL = "../_p/cbas/api/v1/internal/rbac";

  // Catalog sources that can vend storage credentials. Vending is part of the Iceberg REST protocol, so a
  // non-REST source can never offer it and the server rejects the property outright. Keep this in step with
  // IcebergUtils#supportsVendedCredentials on the server.
  // Iceberg credential vending is not exposed in the UI yet. While this is false the option is absent
  // from both dialogs and nothing about the generated DDL changes; flip it to true to reveal it.
  cwConstantsService.icebergVendingEnabled = false;

  cwConstantsService.vendedCredentialsCatalogSources =
    ["REST", "NESSIE_REST", "AWS_GLUE_REST", "S3_TABLES", "BIGLAKE_METASTORE"];

  // The link type each Iceberg catalog source is reached through, as Metadata.Link spells it. A catalog
  // source missing from here is offered no links at all, rather than every one.
  cwConstantsService.icebergCatalogSourceLinkTypes = {
    AWS_GLUE: "S3",
    AWS_GLUE_REST: "S3",
    S3_TABLES: "S3",
    BIGLAKE_METASTORE: "GCS",
    REST: "HTTP",
    NESSIE: "HTTP",
    NESSIE_REST: "HTTP"
  };

  // should we get passwords from the Couchbase server?
  cwConstantsService.getCouchbaseBucketPasswords = false;

  // should we run 'explain' in the background for each query?
  cwConstantsService.autoExplain = false;

  // should we show the bucket analysis pane at all?
  cwConstantsService.showBucketAnalysis = true;

  // allow a suffix to the key used for local storage
  cwConstantsService.localStorageSuffix = "cbas";

  // query language mode for ACE editor
  cwConstantsService.queryMode = 'sql-plus-plus';

  // should queries include an array of credentials? ("creds")
  cwConstantsService.sendCreds = false;

  // query id parameter name (for query cancellation)
  cwConstantsService.queryIdParam = "client_context_id";

  // the following query asks Couchbase for a list of keyspaces, returning the 'id',
  // and a 'has_prim' boolean indicating whether or not it has a primary index, and
  // 'has_sec' indicating secondary indexes. For a different system, just make sure
  // the returned schema has 'id' and 'has_prim'.
  cwConstantsService.keyspaceQuery =`
SELECT meta.*
FROM (
  SELECT ds.DatabaseName,
  ds.DataverseName,
ds.DataverseName || '.' || ds.DatasetName AS datasetFullyQualifiedName,
  ds.DatasetName AS id,
  TRUE AS isDataset,
  ds.BucketName AS bucketName,
  ds.ScopeName AS scopeName,
  ds.CollectionName AS collectionName,
  ds.BucketDataverseName AS linkDataverseName,
  ds.BucketDatabaseName AS linkDatabaseName,
  ds.LinkDataverseName AS linkDataverseName2,
  ds.LinkDatabaseName AS linkDatabaseName2,
  ds.\`Filter\` AS \`filter\`,
  ds.LinkName,
  ds.DatasetType,
  ds.DatatypeName,
  ds.InternalDetails.PrimaryKey as primaryKey,
  ds.InternalDetails.PrimaryKeyTypes as primaryKeyTypes,
  ds.InternalDetails.\`Autogenerated\` as primaryKeyAutogenerated,
  ds.ViewDetails,
  t.Derived.Record.Fields AS ViewFields,
  concat2(', ', (
    SELECT VALUE FieldName || ' ' || ( CASE WHEN LOWER(FieldType) = 'int64' THEN 'BIGINT' ELSE UPPER(FieldType) END) || ( CASE WHEN NOT IsNullable
AND NOT IsMissable THEN ' NOT UNKNOWN' ELSE '' END)
FROM t.Derived.Record.Fields)) AS TypeString,
  (
    SELECT idx.IndexName,
  idx.SearchKey,
  idx.SearchKeyElements,
  idx.SearchKeyType,
  idx.IncludeFields
FROM Metadata.\`Index\` AS idx
WHERE idx.IsPrimary = FALSE
AND idx.IndexStructure != 'SAMPLE'
AND idx.DatabaseName = ds.DatabaseName
AND idx.DatasetName = ds.DatasetName
AND idx.DataverseName = ds.DataverseName) AS indexes,
  EXISTS (
    SELECT VALUE 1
FROM Metadata.\`Index\` AS sampleIdx
WHERE sampleIdx.IndexStructure = 'SAMPLE'
AND sampleIdx.DatabaseName = ds.DatabaseName
AND sampleIdx.DatasetName = ds.DatasetName
AND sampleIdx.DataverseName = ds.DataverseName) AS hasStatistics,
  ds.ExternalDetails.Properties AS externalDetails
FROM Metadata.\`Dataset\` AS ds LEFT
JOIN Metadata.Datatype t ON ds.DatabaseName = t.DatabaseName AND ds.DataverseName = t.DataverseName
AND t.DatatypeName = ds.DatatypeName
WHERE (ds.DataverseName != 'Metadata'
)
UNION ALL
SELECT dv.DatabaseName,
  dv.DataverseName,
  TRUE AS isDataverse,
  (
    SELECT l.Name
FROM Metadata.\`Link\` AS l
WHERE l.DatabaseName = dv.DatabaseName AND l.DataverseName = dv.DataverseName) AS links
FROM Metadata.\`Dataverse\` AS dv
WHERE dv.DataverseName != 'Metadata'

  UNION ALL
SELECT db.DatabaseName,
  TRUE AS isDatabase
FROM Metadata.\`Database\` AS db
WHERE db.DatabaseName != 'System'

  UNION ALL
SELECT DatabaseName,
  DataverseName,
  Name,
  IsActive,
  ClusterName,
  \`Type\` AS LinkType,
  TRUE AS isLink
FROM Metadata.\`Link\`) meta
ORDER BY
  meta.isDatabase DESC,
  meta.isDataverse DESC,
  meta.isLink DESC,
  meta.DatabaseName,
  meta.DataverseName,
  meta.LinkName,
  meta.id;`; // make sure dataverses first, then links, then datasets

  // Keyspace query for Columnar 2.2.0+ with catalog support
  cwConstantsService.keyspaceQuery220 =`
SELECT meta.*
FROM (
  SELECT ds.DatabaseName,
  ds.DataverseName,
ds.DataverseName || '.' || ds.DatasetName AS datasetFullyQualifiedName,
  ds.DatasetName AS id,
  TRUE AS isDataset,
  ds.BucketName AS bucketName,
  ds.ScopeName AS scopeName,
  ds.CollectionName AS collectionName,
  ds.BucketDataverseName AS linkDataverseName,
  ds.BucketDatabaseName AS linkDatabaseName,
  ds.LinkDataverseName AS linkDataverseName2,
  ds.LinkDatabaseName AS linkDatabaseName2,
  ds.\`Filter\` AS \`filter\`,
  ds.LinkName,
  ds.DatasetType,
  ds.DatatypeName,
  ds.InternalDetails.PrimaryKey as primaryKey,
  ds.InternalDetails.PrimaryKeyTypes as primaryKeyTypes,
  ds.InternalDetails.\`Autogenerated\` as primaryKeyAutogenerated,
  ds.ViewDetails,
  t.Derived.Record.Fields AS ViewFields,
  concat2(', ', (
    SELECT VALUE FieldName || ' ' || ( CASE WHEN LOWER(FieldType) = 'int64' THEN 'BIGINT' ELSE UPPER(FieldType) END) || ( CASE WHEN NOT IsNullable
AND NOT IsMissable THEN ' NOT UNKNOWN' ELSE '' END)
FROM t.Derived.Record.Fields)) AS TypeString,
  (
    SELECT idx.IndexName,
  idx.SearchKey,
  idx.SearchKeyElements,
  idx.SearchKeyType,
  idx.IncludeFields
FROM Metadata.\`Index\` AS idx
WHERE idx.IsPrimary = FALSE
AND idx.IndexStructure != 'SAMPLE'
AND idx.DatabaseName = ds.DatabaseName
AND idx.DatasetName = ds.DatasetName
AND idx.DataverseName = ds.DataverseName) AS indexes,
  EXISTS (
    SELECT VALUE 1
FROM Metadata.\`Index\` AS sampleIdx
WHERE sampleIdx.IndexStructure = 'SAMPLE'
AND sampleIdx.DatabaseName = ds.DatabaseName
AND sampleIdx.DatasetName = ds.DatasetName
AND sampleIdx.DataverseName = ds.DataverseName) AS hasStatistics,
  ds.ExternalDetails.Properties AS externalDetails
FROM Metadata.\`Dataset\` AS ds LEFT
JOIN Metadata.Datatype t ON ds.DatabaseName = t.DatabaseName AND ds.DataverseName = t.DataverseName
AND t.DatatypeName = ds.DatatypeName
WHERE (ds.DataverseName != 'Metadata'
)
UNION ALL
SELECT dv.DatabaseName,
  dv.DataverseName,
  TRUE AS isDataverse,
  (
    SELECT l.Name
FROM Metadata.\`Link\` AS l
WHERE l.DatabaseName = dv.DatabaseName AND l.DataverseName = dv.DataverseName) AS links
FROM Metadata.\`Dataverse\` AS dv
WHERE dv.DataverseName != 'Metadata'

  UNION ALL
SELECT db.DatabaseName,
  TRUE AS isDatabase
FROM Metadata.\`Database\` AS db
WHERE db.DatabaseName != 'System'
  UNION ALL
SELECT DatabaseName,
  DataverseName,
  Name,
  IsActive,
  ClusterName,
  \`Type\` AS LinkType,
  TRUE AS isLink
FROM Metadata.\`Link\`
  UNION ALL
SELECT
  c.CatalogName,
  c.CatalogType, 
  (SELECT VALUE p.\`Value\`
   FROM c.CatalogDetails.Properties As p
   WHERE p.Name = "catalogSource"
  )[0] AS CatalogSource, 
  (SELECT VALUE p.\`Value\`
   FROM c.CatalogDetails.Properties As p
   WHERE p.Name = "name"
  )[0] AS LinkName, 
  (SELECT VALUE p.\`Value\`
   FROM c.CatalogDetails.Properties As p
   WHERE p.Name = "vendedCredentials"
  )[0] AS VendedCredentials, 
  TRUE AS isCatalog
FROM Metadata.\`Catalog\` AS c) meta
ORDER BY
  meta.isDatabase DESC,
  meta.isDataverse DESC,
  meta.isLink DESC,
  meta.isCatalog DESC,
  meta.DatabaseName,
  meta.DataverseName,
  meta.LinkName,
  meta.id;`;

  // should we permit schema inquiries in the bucket analysis pane?
  cwConstantsService.showSchemas = false;

  // labels for different types of buckets in the analysis pane
  cwConstantsService.analysisFirstSection = "Datasets";
  cwConstantsService.analysisSecondSection = "Cluster Buckets";

  // list of trigger queries to update the bucket insights after
  cwConstantsService.bucketInsightsUpdateTriggers = ["CREATE DATAVERSE", "DROP DATAVERSE", "CONNECT LINK", "DISCONNECT LINK",
                                                     "CREATE DATASET", "CREATE EXTERNAL DATASET", "DROP DATASET", "CREATE INDEX",
                                                     "DROP INDEX", "CREATE ANALYTICS COLLECTION", "DROP ANALYTICS COLLECTION",
                                                     "CREATE ANALYTICS SCOPE", "DROP ANALYTICS SCOPE", "ALTER COLLECTION",
                                                     "CREATE ANALYTICS VIEW", "DROP ANALYTICS VIEW", "DROP LINK",
                                                     "CREATE OR REPLACE ANALYTICS VIEW", "CREATE DATABASE", "CREATE SCOPE",
                                                     "CREATE COLLECTION", "DROP DATABASE", "DROP SCOPE", "DROP COLLECTION",
                                                     "CREATE VIEW", "CREATE OR REPLACE VIEW", "DROP VIEW",
                                                     "ANALYZE COLLECTION", "ANALYZE DATASET"];

  cwConstantsService.healthCheckURL = "../_p/cbas/api/v1/ping";

  // should we show the query options button?
  cwConstantsService.showOptions = true;

  // default max warnings returned by user queries
  cwConstantsService.maxWarnings = 10;

  // default max bytes for the response until the user gets the "too big" error
  cwConstantsService.maxAceSize = 10485760;

  // default max bytes for the in progress response until the user gets the "too big for UI" error
  cwConstantsService.maxSizeForUI = 262144000; // 250MB

  // external collection constants start
  cwConstantsService.externalCollectionTypes = ['s3', 'azureblob', 'azuredatalake', 'gcs'];
  cwConstantsService.defaultQueryContextDatabase = "Default";
  cwConstantsService.defaultQueryContextScope = "Default";

  cwConstantsService.isExternalCollection = function (type) {
    return cwConstantsService.externalCollectionTypes.includes(type)
  };

  cwConstantsService.isIcebergTable = function (shadow) {
    return shadow['table-format'] === 'iceberg';
  };

  // delta is a table format, not a file format: it is declared in the WITH clause as
  // "table-format", and the engine rejects any "format" other than parquet alongside it
  cwConstantsService.isDeltaFormat = function (format) {
    return format === 'delta';
  };

  // delta is unsupported on azure blob storage, the engine rejects it at DDL time
  cwConstantsService.supportsDeltaFormat = function (linkType) {
    return cwConstantsService.isExternalCollection(linkType) && linkType !== 'azureblob';
  };

  cwConstantsService.requireTypeDefinition = function (format) {
    return ['csv', 'tsv'].includes(format);
  };
  // external collection constants end

  //
  //
  // all done creating the service, now return it
  //

  return cwConstantsService;
}
