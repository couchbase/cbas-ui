/*
Copyright 2017-Present Couchbase, Inc.

Use of this software is governed by the Business Source License included in
the file licenses/BSL-Couchbase.txt.  As of the Change Date specified in that
file, in accordance with the Business Source License, use of this software will
be governed by the Apache License, Version 2.0, included in the file
licenses/APL2.txt.
*/

import angular from "angular";
import _ from "lodash";
import js_beautify from "js-beautify";
import uiBootstrap from "angular-ui-bootstrap";

import mnPendingQueryKeeper from "components/mn_pending_query_keeper";
import mnPoolDefault from "components/mn_pool_default";
import mnPools from "components/mn_pools";

import cwConstantsService from "../cbas/cw_constants_service.js";
import validateCbasService from "./validate_cbas_service.js";

// One PEM-encoded certificate
const PEM_CERTIFICATE = /-----BEGIN [^\n]*CERTIFICATE-----[\s\S]*?-----END [^\n]*CERTIFICATE-----/;

export default 'cwQueryService';

angular
  .module('cwQueryService', [uiBootstrap, validateCbasService, mnPendingQueryKeeper, cwConstantsService,
                             mnPoolDefault, mnPools, mnPoolDefault])
  .factory('cwQueryService', cwQueryServiceFactory);


cwQueryServiceFactory.$inject = ["$rootScope", "$q", "$uibModal", "$timeout", "$http", "validateCbasService", "mnPendingQueryKeeper", "cwConstantsService", "qwQueryPlanService", "mnPoolDefault", "mnPools", "qwDialogService"];

function cwQueryServiceFactory($rootScope, $q, $uibModal, $timeout, $http, validateCbasService, mnPendingQueryKeeper, cwConstantsService, qwQueryPlanService, mnPoolDefault, mnPools, qwDialogService) {

  var cwQueryService = {};
  mnPools.get().then(function (pools) {cwQueryService.pools = pools;});

  //
  // remember which tab is selected for output style: JSON, table, or tree
  //

  cwQueryService.outputTab = 1;     // remember selected output tab
  cwQueryService.datasetDisconnectedState = -1;
  cwQueryService.datasetUnknownState = -2;
  cwQueryService.externalDatasetState = -3;
  cwQueryService.selectTab = function (newTab) {
    cwQueryService.outputTab = newTab;
  };
  cwQueryService.isSelected = function (checkTab) {
    return cwQueryService.outputTab === checkTab;
  };
  cwQueryService.validated = validateCbasService;

  cwQueryService.atLeast70 = mnPoolDefault.export.compat.atLeast70;
  cwQueryService.atLeast71 = mnPoolDefault.export.compat.atLeast71;
  cwQueryService.atLeast72 = mnPoolDefault.export.compat.atLeast72;

  // Helper to check EA version from prodCompatVersion
  function isAtLeastEA220() {
    var prodVersion = mnPoolDefault.export.thisNode && mnPoolDefault.export.thisNode.prodCompatVersion;
    if (!prodVersion) return false;
    
    // Extract version numbers, handling build metadata like "2.2.0-1213" and missing patch like "2.2"
    var versionMatch = String(prodVersion).match(/^(\d+)\.(\d+)(?:\.(\d+))?/);
    if (!versionMatch) return false;
    
    var version = [Number(versionMatch[1]), Number(versionMatch[2]), Number(versionMatch[3] || 0)];
    var target = [2, 2, 0];
    
    for (var i = 0; i < 3; i++) {
      if (version[i] < target[i]) return false;
      if (version[i] > target[i]) return true;
    }
    return true;
  }

  cwQueryService.dataWIPTooBigForUI = false;
  cwQueryService.lastProgressResult = 0;
  cwQueryService.isDataWIPTooBigForUI = function () {
    return cwQueryService.dataWIPTooBigForUI;
  }

  // analytics monitoring

  var monitoringOptions = {
    selectedTab: 1,
    autoUpdate: true,
    active_sort_by: 'elapsedTime',
    active_sort_reverse: true,
    completed_sort_by: 'elapsedTime',
    completed_sort_reverse: true,
    open_sort_by: 'elapsedTime',
    open_sort_reverse: true,
    prepared_sort_by: 'elapsedTime',
    prepared_sort_reverse: true
  };
  cwQueryService.selectMonitoringTab = function (newTab) {
    monitoringOptions.selectedTab = newTab;
    saveStateToStorage();
  };
  cwQueryService.getMonitoringSelectedTab = function () {
    return monitoringOptions.selectedTab;
  };
  cwQueryService.isMonitoringSelected = function (checkTab) {
    return monitoringOptions.selectedTab === checkTab;
  };
  cwQueryService.getMonitoringAutoUpdate = function () {
    return monitoringOptions.autoUpdate;
  };
  cwQueryService.setMonitoringAutoUpdate = function (newValue) {
    monitoringOptions.autoUpdate = newValue;
    saveStateToStorage();
  };
  cwQueryService.getMonitoringOptions = function () {
    return monitoringOptions
  };

  cwQueryService.monitoring = {
    active_requests: active_requests,
    completed_requests: completed_requests,
    open_requests: open_requests,

    active_updated: active_updated,
    completed_updated: completed_updated,
    open_updated: open_updated,
  };

  cwQueryService.updateQueryMonitoring = updateQueryMonitoring;

  cwQueryService.showErrorDialog = showErrorDialog;
  cwQueryService.showWarningDialog = showWarningDialog;
  cwQueryService.showConfirmationDialog = showConfirmationDialog;

  var defaultProxyTimeout = 1800; // default ns_server proxy timeout in seconds
  var active_requests = [];
  var completed_requests = [];
  var open_requests = [];
  var active_updated = "never"; // last update time
  var completed_updated = "never"; // last update time
  var open_updated = "never"; // last update time


  // access to our most recent query result, and functions to traverse the history
  // of different results

  cwQueryService.getResult = function () {
    return lastResult;
  };
  cwQueryService.getCurrentIndexNumber = getCurrentIndexNumber;
  cwQueryService.getCurrentIndex = getCurrentIndex;
  cwQueryService.setCurrentIndex = setCurrentIndex;
  cwQueryService.clearHistory = clearHistory;
  cwQueryService.clearCurrentQuery = clearCurrentQuery;
  cwQueryService.hasPrevResult = hasPrevResult;
  cwQueryService.hasNextResult = hasNextResult;
  cwQueryService.prevResult = prevResult;
  cwQueryService.nextResult = nextResult;
  cwQueryService.addNewQueryAtEndOfHistory = addNewQueryAtEndOfHistory;

  cwQueryService.canCreateBlankQuery = canCreateBlankQuery;

  cwQueryService.getPastQueries = function () {
    return (pastQueries);
  }
  cwQueryService.getQueryHistoryLength = function () {
    return (pastQueries.length);
  }

  cwQueryService.emptyResult = emptyResult;

  //
  // managing links
  //

  cwQueryService.awsRegions = [];
  cwQueryService.createLink = createLink;
  cwQueryService.createCatalog = createCatalog;
  cwQueryService.fetchIcebergNamespaces = fetchIcebergNamespaces;
  cwQueryService.fetchIcebergTables = fetchIcebergTables;
  cwQueryService.editLink = editLink;
  cwQueryService.testLink = testLink;
  cwQueryService.getAwsSupportedRegions = getAwsSupportedRegions;
  cwQueryService.getCachedLinkInfo = getCachedLinkInfo;
  cwQueryService.convertAPIdataToDialogScope = convertAPIdataToDialogScope;
  cwQueryService.PEM_CERTIFICATE = PEM_CERTIFICATE;

  //
  // keep track of the bucket and field names we have seen, for use in autocompletion
  //

  cwQueryService.autoCompleteTokens = {}; // keep a map, name and kind
  cwQueryService.autoCompleteArray = [];  // array for use with Ace Editor

  // execute queries, and keep track of when we are busy doing so

  cwQueryService.executingQuery = {busy: false};
  cwQueryService.currentQueryRequest = null;
  cwQueryService.currentQueryRequestID = null;
  cwQueryService.executeQuery = executeQuery;
  cwQueryService.cancelQuery = cancelQuery;
  cwQueryService.cancelQueryById = cancelQueryById;

  cwQueryService.executeQueryUtil = executeQueryUtil;

  cwQueryService.saveStateToStorage = saveStateToStorage;

  // update store the metadata about buckets

  cwQueryService.buckets = [];
  cwQueryService.bucket_names = [];
  cwQueryService.clusterBuckets = [];
  cwQueryService.shadows = [];
  cwQueryService.linkFreshness = {};
  cwQueryService.getLinkFreshness = getLinkFreshness;
  cwQueryService.getLinkBucketsDown = getLinkBucketsDown;
  cwQueryService.applyShadowingStats = applyShadowingStats;
  cwQueryService.furthestBehind = null;
  cwQueryService.freshnessKnown = true;
  cwQueryService.someNotIngesting = false;
  cwQueryService.linkBucketsDown = {};
  cwQueryService.furthestBehindChoices = [0, 5, 10, 25];
  cwQueryService.setFurthestBehind = setFurthestBehind;
  // what the workbench knows about the ingestion status request itself (MB-75896)
  cwQueryService.ingestionStatus = {
    failures: 0,        // consecutive failed polls
    error: null,        // shown once FAILURES_BEFORE_ERROR polls in a row have failed
    forbidden: false,   // 403: the user may not see ingestion status
    stale: false,       // what is shown is older than the last poll
    asOf: null,         // ms since the epoch: when the figures shown were current
    empty: false        // the server reported no ingestion this user may see
  };
  cwQueryService.indexes = [];
  cwQueryService.dataverses = [];
  cwQueryService.databases = [];

  cwQueryService.scopeNames = [];
  cwQueryService.databaseNames = [];
  cwQueryService.filteredDatabaseNames = [];
  cwQueryService.filteredScopes = {};
  cwQueryService.dataverse_links = {};
  cwQueryService.global_links = [];
  cwQueryService.catalogs = [];
  cwQueryService.links = [];
  cwQueryService.updateBuckets = updateBuckets;             // get list of buckets
  cwQueryService.getSchemaForBucket = getSchemaForBucket;   // get schema
  cwQueryService.testAuth = testAuth; // check passward
  cwQueryService.loadingBuckets = false;
  cwQueryService.planFormat = 'json';
  cwQueryService.fetchingStats = false;
  cwQueryService.isAllowedMultiStatement = isAllowedMultiStatement;
  cwQueryService.addAdvise = addAdvise;
  cwQueryService.realStatementCount = realStatementCount;
  cwQueryService.showEmptyScopes = true;
  cwQueryService.globalLinks = false;

  var explainTextFormat = "text";
  var explainJsonFormat = "json";
  var queryApiTextPlanFormat = "STRING";
  var planFormatStartIndex = 8; // "explain (json | text)"
  //    mnAuthService.whoami().then(function (resp) {
  //      if (resp) cwQueryService.user = resp;
  //    });

  const queryEditorSource = "query_editor";
  const uiInsightsSource = "ui_insights";
  const schemaInferSource = "ui_schema_infer";
  const uiMonitoringSource = "ui_monitoring";

  // for the front-end, distinguish error status and good statuses

  cwQueryService.status_success = status_success;
  cwQueryService.status_fail = status_fail;
  cwQueryService.status_partial = status_partial;

  var partialSuccessStatus = "partial success";

  function status_success() {
    return (lastResult.status == 'success');
  }

  // some statements of a multi-statement request succeeded and at least one failed
  function status_partial() {
    return (lastResult.status == partialSuccessStatus);
  }

  function status_fail() {
    return (lastResult.status == '400' ||
      lastResult.status == 'errors' ||
      lastResult.status == '500' ||
      lastResult.status == '404' ||
      lastResult.status == 'stopped');
  }

  //
  // here are some options we use while querying
  //

  cwQueryService.options = {
    timings: false,
    max_parallelism: "",
    scan_consistency: "not_bounded",
    positional_parameters: [],
    named_parameters: [],
    query_timeout: defaultProxyTimeout,
    multi_statement: true,
    furthest_behind: 5
  };

  // clone options so we can have a scratch copy for the dialog box
  cwQueryService.clone_options = function () {
    return {
      timings: cwQueryService.options.timings,
      max_parallelism: cwQueryService.options.max_parallelism,
      scan_consistency: cwQueryService.options.scan_consistency,
      positional_parameters: cwQueryService.options.positional_parameters.slice(),
      named_parameters: cwQueryService.options.named_parameters.slice(),
      query_timeout: cwQueryService.options.query_timeout,
      multi_statement: cwQueryService.options.multi_statement,
      furthest_behind: cwQueryService.options.furthest_behind
    };
  };

  // defaults for the options a saved set of preferences may predate
  var defaultOptions = cwQueryService.clone_options();

  //
  // a few variables for keeping track of the doc editor
  //

  cwQueryService.doc_editor_options = {
    selected_bucket: null,
    query_busy: false,
    limit: 10,
    offset: 0,
    where_clause: '',
    current_query: '',
    current_bucket: '',
    current_result: []
  };

  //
  // this structure holds the current query text, the current query result,
  // and defines the object for holding the query history
  //

  function QueryResult(status, elapsedTime, executionTime, resultCount, resultSize, result,
                       data, query, requestID, explainResult, mutationCount, processedObjects, queueWaitTime,
                       warningCount, warnings, limitedWarningsCount, queryContext, chart_options, tooBigForUI,
                       compileTime, metrics,
                       adviceText, isAdviseQuery, adviceDetails) {
    this.status = status;
    this.resultCount = resultCount;
    this.mutationCount = mutationCount;
    this.resultSize = resultSize;
    this.processedObjects = processedObjects;
    this.queueWaitTime = truncateTime(queueWaitTime);
    this.result = result;
    this.data = data;
    this.query = query;
    this.queryContext = queryContext;
    this.requestID = requestID;
    this.explainResult = explainResult;
    if (explainResult)
      this.explainResultText = JSON.stringify(explainResult, null, '  ');
    else
      this.explainResultText = "";

    this.elapsedTime = truncateTime(elapsedTime);
    this.executionTime = truncateTime(executionTime);
    this.compileTime = truncateTime(compileTime);
    this.metrics = metrics;
    this.warningCount = warningCount;
    this.warnings = warnings;
    this.limitedWarningsCount = limitedWarningsCount;
    this.chart_options = chart_options;
    this.tooBigForUI = tooBigForUI;
    this.adviceText = adviceText || "";
    this.isAdviseQuery = !!isAdviseQuery;
    this.adviceDetails = adviceDetails || {current: [], recommended: []};
  };

  function getClusterBuckets() {
    var clusterBucketsRequest = {
      url: cwConstantsService.clusterBucketsURL,
      method: "GET",
      headers: {'Content-Type': 'application/json', 'ignore-401': 'true'}
    };
    return ($http(clusterBucketsRequest));
  }

  // elapsed and execution time come back with ridiculous amounts of
  // precision, and some letters at the end indicating units.

  function truncateTime(timeStr) {
    var timeEx = /([0-9.]+)([a-z]+)/i; // number + time unit string

    if (timeStr && timeEx.test(timeStr)) {
      var parts = timeEx.exec(timeStr);
      var num = Number(parts[1]).toFixed(2); // truncate number part
      if (!isNaN(num))
        return (num + parts[2]);
    }

    return (timeStr); // couldn't match, just return orig value
  }

  function formatErrorMessages(errors) {
    if (!errors)
      return "";

    if (_.isArray(errors))
      return errors.map(err => err && (err.msg || err.message || JSON.stringify(err))).join("\n");

    if (_.isString(errors))
      return errors;

    if (_.isObject(errors))
      return JSON.stringify(errors, null, 2);

    return String(errors);
  }

  QueryResult.prototype.clone = function () {
    return new QueryResult(this.status, this.elapsedTime, this.executionTime, this.resultCount,
                           this.resultSize, this.result, this.data, this.query, this.requestID, this.explainResult,
                           this.mutationCount, this.processedObjects, this.queueWaitTime, this.warningCount, this.warnings,
                           this.limitedWarningsCount, this.queryContext, this.chart_options, this.tooBigForUI,
                           this.compileTime, this.metrics,
                           this.adviceText, this.isAdviseQuery, this.adviceDetails
                          );
  };
  QueryResult.prototype.copyIn = function (other) {
    this.status = other.status;
    this.elapsedTime = truncateTime(other.elapsedTime);
    this.executionTime = truncateTime(other.executionTime);
    this.compileTime = truncateTime(other.compileTime);
    this.metrics = other.metrics;
    this.resultCount = other.resultCount;
    this.processedObjects = other.processedObjects;
    this.queueWaitTime = truncateTime(other.queueWaitTime);
    this.mutationCount = other.mutationCount;
    this.resultSize = other.resultSize;
    this.result = other.result;
    this.data = other.data;
    this.query = other.query;
    this.requestID = other.requestID;
    this.explainResult = other.explainResult;
    this.explainResultText = other.explainResultText;
    this.warningCount = other.warningCount;
    this.warnings = other.warnings;
    this.limitedWarningsCount = other.limitedWarningsCount;
    this.queryContext = other.queryContext;
    this.chart_options = other.chart_options;
    this.tooBigForUI = other.tooBigForUI;
    this.adviceText = other.adviceText;
    this.isAdviseQuery = other.isAdviseQuery;
    this.adviceDetails = other.adviceDetails || {current: [], recommended: []};
    this.statements = other.statements;
  };

  function extractIndexAdviceDetails(result) {
    const sections = {current: new Set(), recommended: new Set()};
    collectIndexAdvice(result, sections, 0);
    return {
      current: Array.from(sections.current),
      recommended: Array.from(sections.recommended)
    };
  }

  function collectIndexAdvice(node, sections, depth) {
    // Index advisor responses can be nested fairly deeply; allow more levels
    // before giving up to ensure we don't miss index_statement entries.
    if (depth > 20 || node === undefined || node === null)
      return;

    if (_.isArray(node)) {
      node.forEach(function (item) {
        collectIndexAdvice(item, sections, depth + 1);
      });
      return;
    }

    if (_.isObject(node)) {
      const adviseInfo = node.adviseinfo || (node.advice && node.advice.adviseinfo);

      if (adviseInfo) {
        if (_.isArray(adviseInfo.current_indexes)) {
          adviseInfo.current_indexes.forEach(function (idx) {
            const stmt = idx && (idx.index_statement || idx.statement || idx.ddl || idx.toString());
            if (stmt)
              sections.current.add(stmt);
          });
        }

        const recommended = adviseInfo.recommended_indexes;
        if (recommended) {
          const addRecommended = function (arr) {
            if (_.isArray(arr)) {
              arr.forEach(function (idx) {
                const stmt = idx && (idx.index_statement || idx.statement || idx.ddl || idx.toString());
                if (stmt)
                  sections.recommended.add(stmt);
              });
            }
          };
          addRecommended(recommended.indexes);
          addRecommended(recommended.covering_indexes);
        }
      }

      _.forOwn(node, function (value) {
        collectIndexAdvice(value, sections, depth + 1);
      });
    }
  }

  QueryResult.prototype.set_chart_options = function(new_options) {
    this.chart_options = new_options;
  }

  //
  // structures for remembering queries and results
  //

  var dummyResult = new QueryResult('', '', '', '', '', '', {}, '', '');
  var lastResult = dummyResult.clone();
  var savedResultTemplate = dummyResult.clone();
  savedResultTemplate.status = "cached query";
  savedResultTemplate.result = '{"data_not_cached": "Hit execute to rerun query"}';
  savedResultTemplate.data = {data_not_cached: "Hit execute to rerun query"};
  savedResultTemplate.explainResult = savedResultTemplate.data;
  savedResultTemplate.explainResultText = savedResultTemplate.result;

  var newQueryTemplate = dummyResult.clone();
  newQueryTemplate.status = "Not yet run";
  newQueryTemplate.result = '{"no_data_yet": "Hit execute to run query"}';
  newQueryTemplate.data = {no_data_yet: "Hit execute to run query"};

  var executingQueryTemplate = dummyResult.clone();
  executingQueryTemplate.status = "Executing";
  executingQueryTemplate.result = '{"status": "Executing statement"}';
  executingQueryTemplate.data = {status: "Executing statement"};
  executingQueryTemplate.resultSize = 0;
  executingQueryTemplate.resultCount = 0;
  executingQueryTemplate.processedObjects = 0;
  executingQueryTemplate.warningCount = 0;


  var pastQueries = [];       // keep a history of past queries and their results
  var currentQueryIndex = 0;  // where in the array are we? we start past the
  // end of the array, since there's no history yet

  function emptyResult() {
    return (!pastQueries[currentQueryIndex] ||
      pastQueries[currentQueryIndex].result === savedResultTemplate.result);
  }

  //
  // where are we w.r.t. the query history?
  //

  function getCurrentIndex() {
    return (currentQueryIndex + 1) + "/" + (pastQueries.length == 0 ? 1 : pastQueries.length);
  }

  function getCurrentIndexNumber() {
    return (currentQueryIndex);
  }

  function setCurrentIndex(index) {
    if (index < 0 || index >= pastQueries.length)
      return;

    currentQueryIndex = index;

    $timeout(function () {
      lastResult.copyIn(pastQueries[currentQueryIndex]);
    }, 50);
  }

  //
  // we want to store our state in the browser, if possible
  //

  function supportsHtml5Storage() {
    try {
      return 'localStorage' in window && window['localStorage'] !== null;
    } catch (e) {
      return false;
    }
  }

  var hasLocalStorage = supportsHtml5Storage();
  var localStorageKey = 'CouchbaseQueryWorkbenchState_' + window.location.host
    + cwConstantsService.localStorageSuffix;

  function loadStateFromStorage() {
    // make sure we have local storage

    //console.log("Trying to load from storage...");

    if (hasLocalStorage && _.isString(localStorage[localStorageKey])) try {
      var savedState = JSON.parse(localStorage[localStorageKey]);
      //console.log("Got saved state: " + JSON.stringify(savedState));
      if (savedState.lastResult) {
        //console.log("Got last result: " + JSON.stringify(savedState.lastResult));
        lastResult.copyIn(savedState.lastResult);
        currentQueryIndex = savedState.currentQueryIndex;
        pastQueries = savedState.pastQueries;
        cwQueryService.outputTab = savedState.outputTab;
        if (savedState.options) {
          // mutated in place, as the controller holds a reference to this object
          _.assign(cwQueryService.options, _.defaults(savedState.options, defaultOptions));
        }
          //reset timings because we don't want to save this across sessions
          //it is expensive full accounting of all operators, not samples
          cwQueryService.options.timings = false;
        if (savedState.doc_editor_options) {
          cwQueryService.doc_editor_options = savedState.doc_editor_options;
        }
      } else
        console.log("No last result");
    } catch (err) {
      console.log("Error loading state: " + err);
    }
  }


  function saveStateToStorage() {
    // nop if we don't have local storage
    if (!hasLocalStorage)
      return;

    // create a structure to hold the current state. To save state we will only
    // save queries, and not their results (which might well exceed the 5MB
    // we have available

    var savedState = {};
    savedState.pastQueries = [];
    savedState.outputTab = cwQueryService.outputTab;
    savedState.currentQueryIndex = currentQueryIndex;
    savedState.lastResult = savedResultTemplate.clone();
    savedState.lastResult.query = lastResult.query;
    savedState.lastResult.queryContext = lastResult.queryContext;
    savedState.options = cwQueryService.options;

    savedState.doc_editor_options = {
      selected_bucket: cwQueryService.doc_editor_options.selected_bucket,
      query_busy: false,
      limit: cwQueryService.doc_editor_options.limit,
      offset: cwQueryService.doc_editor_options.offset,
      where_clause: cwQueryService.doc_editor_options.where_clause,
      current_query: '',
      current_bucket: cwQueryService.doc_editor_options.current_bucket,
      current_result: [] // don't want to save the results - they could be big
    };

    _.forEach(pastQueries, function (queryRes, index) {
      var qcopy = savedResultTemplate.clone();
      qcopy.query = queryRes.query;
      qcopy.queryContext = queryRes.queryContext;
      qcopy.chart_options = queryRes.chart_options;
      savedState.pastQueries.push(qcopy);
    });

    //console.log("saving state, len: " + JSON.stringify(savedState).length);

    // there is no cross browser means to determine how much local
    // storage space is available. When we get an exception, warn the user
    // and let them figure out what to do
    try {
      localStorage[localStorageKey] = JSON.stringify(savedState);
    } catch (e) {
      // if the save failed, notify the user
      showWarningDialog("Warning: Unable to save query history, browser local storage exhausted. You can still run queries, but they won't be saved for future sessions. Try removing large queries from history.")
    }
    //
    //console.log("Saving state to storage: " + JSON.stringify(savedState));
  }

  //
  // functions for adding new tokens and refreshing the token array
  //

  function addToken(token, type) {
    //console.log("Adding token: " + token + " type: " + type);
    // see if the token needs to be quoted
    if (token.indexOf('`') == -1 &&
      (token.indexOf(' ') >= 0 || token.indexOf('-') >= 0))
      token = '`' + token + '`';

    // if the token isn't already there, add it
    if (!cwQueryService.autoCompleteTokens[token])
      cwQueryService.autoCompleteTokens[token] = type;

    // if the token is already known, but the type is new, add it to the list
    else if (cwQueryService.autoCompleteTokens[token].indexOf(type) == -1)
      cwQueryService.autoCompleteTokens[token] += ", " + type;
  };


  function refreshAutoCompleteArray() {
    cwQueryService.autoCompleteArray.length = 0;

    for (var key in cwQueryService.autoCompleteTokens) {
      //console.log("Got autoCompleteToken key: " + key);
      cwQueryService.autoCompleteArray.push(
        {caption: key, snippet: key, meta: cwQueryService.autoCompleteTokens[key]});
    }
  };


  //
  // go over a schema and recursively put all the field names in our name map
  //

  function getFieldNamesFromSchema(schema, prefix) {
    //console.log("Got schema: " + JSON.stringify(schema, null, 4));
    for (var i = 0; i < schema.length; i++)
      _.forEach(schema[i]['properties'], function (field, field_name) {
        //console.log("Adding field: " + prefix + field_name);
        //console.log("  field[properties]: " + field['properties']);
        //console.log("  field[items]: " + field['items']);
        //if (field['items'])
        // console.log("    field[items].subtype: " + field['items'].subtype);

        addToken(prefix + field_name, "field");
        // if the field has sub-properties, make a recursive call
        if (field['properties']) {
          getFieldNamesFromSchema([field], prefix + field_name + ".");
        }

        // if the field has 'items', it is an array, make recursive call with array type
        if (field['items'] && field['items'].subtype) {
          getFieldNamesFromSchema([field['items'].subtype], prefix + field_name + "[0].");
        } else if (_.isArray(field['items'])) for (var i = 0; i < field['items'].length; i++)
          if (field['items'][i].subtype) {
            getFieldNamesFromSchema([field['items'][i].subtype], prefix + field_name + "[0].");
          }
      });
  }

  //
  // for error checking, it would be nice highlight when a specified field is not found
  // in a given schema
  //

  function isFieldNameInSchema(schema, fieldName) {
    // all schemas have the name "*"
    if (fieldName == "*")
      return true;
    // the field name might be a plain string, it might be suffixed with "[]", and it might
    // have a subfield expression starting with a "."
    var firstDot = fieldName.indexOf(".");
    var fieldPrefix = fieldName.substring(0, (firstDot >= 0 ? firstDot : fieldName.length));
    var fieldSuffix = (firstDot >= 0 ? fieldName.substring(firstDot + 1) : "");
    var arrayIndex = fieldPrefix.indexOf("[");
    if (arrayIndex >= 0)
      fieldPrefix = fieldPrefix.substring(0, fieldPrefix.indexOf("["));

    //console.log("fieldPrefix: *" + fieldPrefix + "* suffix: *" + fieldSuffix + "*");

    for (var i = 0; i < schema.length; i++) // for each flavor
      for (var field_name in schema[i]['properties']) {
        if (field_name == fieldPrefix) { // found a possible match
          if (fieldSuffix.length == 0)  // no subfields? we're done, yay!
            return true;

          var field = schema[i]['properties'][field_name];
          // if we had an array expr, check subfields against the array schema
          if (arrayIndex > -1 && field['items'] && field['items'].subtype &&
            isFieldNameInSchema([field['items'].subtype], fieldSuffix))
            return true;

          // if we have a non-array, check the subschema
          if (arrayIndex == -1 && field['properties'] &&
            isFieldNameInSchema([field], fieldSuffix))
            return true;
        }
      }

    // if we get this far without finding it, return false
    return false;
  }

  //
  // we also keep a history of executed queries and their results
  // we will permit forward and backward traversal of the history
  //

  var tempResult = "Processing";
  var tempData = {status: "processing"};

  //
  // we can create a blank query at the end of history if we're at the last slot, and
  // the query there has already been run
  //

  function canCreateBlankQuery() {
    return (currentQueryIndex == pastQueries.length - 1 &&
            (lastResult.query !== void 0) &&
      lastResult.query.trim() === pastQueries[pastQueries.length - 1].query.trim() &&
      lastResult.status != newQueryTemplate.status &&
      !cwQueryService.executingQuery.busy);
  }

  function hasPrevResult() {
    return currentQueryIndex > 0;
  }

  // we can go forward if we're back in the history, or if we are at the end and
  // want to create a blank history element
  function hasNextResult() {
    return (currentQueryIndex < pastQueries.length - 1) ||
      canCreateBlankQuery();
  }

  function prevResult() {
    if (currentQueryIndex > 0) // can't go earlier than the 1st
    {
      // if we are going backward from the end of the line, from a query that
      // has been edited but hasn't been run yet, we need to add it to the
      // history

      if (currentQueryIndex === (pastQueries.length - 1) &&
          (lastResult.query !== void 0) &&
        lastResult.query.trim() !== pastQueries[pastQueries.length - 1].query.trim()) {
        var newResult = newQueryTemplate.clone();
        newResult.query = lastResult.query;
        pastQueries.push(newResult);
        currentQueryIndex++;
      }

      //
      // the following gross hack is due to an angular issue where it doesn't
      // successfully detect *some* changes in the result data, and thus doesn't
      // update the table. So we set the result to blank, then back to a value
      // after a certain delay.
      //

      lastResult.result = tempResult; // blank values
      lastResult.data = tempData;
      currentQueryIndex--;

      return $timeout(function () {
        lastResult.copyIn(pastQueries[currentQueryIndex]);
      }, 50);
    }
  }

  function nextResult() {
    if (currentQueryIndex < pastQueries.length - 1) // can we go forward?
    {

      //
      // see comment above about the delay hack.
      //

      lastResult.result = tempResult; // blank values
      lastResult.data = tempData;
      currentQueryIndex++;

      return $timeout(function () {
        lastResult.copyIn(pastQueries[currentQueryIndex]);
      }, 50);
    }

    // if the end query has been run, and is unedited, create a blank query
    else if (canCreateBlankQuery()) {
      addNewQueryAtEndOfHistory();
    }
  }

  function addNewQueryAtEndOfHistory(query) {
    // if the end of the history is a blank query, add it there.

    if (pastQueries.length > 0 && pastQueries[pastQueries.length - 1].query.length == 0) {
      pastQueries[pastQueries.length - 1].query = query;
    }

    // otherwise, add a new query at the end of history

    else {
      var newResult = newQueryTemplate.clone();
      if (query)
        newResult.query = query;
      else
        newResult.query = "";
      newResult.queryContext = lastResult.queryContext; // use the current context for the blank query
      pastQueries.push(newResult);
    }

    currentQueryIndex = pastQueries.length - 1;
    lastResult.copyIn(pastQueries[currentQueryIndex]);
  }

  //
  // clear the entire query history
  //

  function clearHistory() {
    // don't clear the history if existing queries are already running
    if (cwQueryService.executingQuery.busy)
      return;

    lastResult.copyIn(dummyResult);
    pastQueries.length = 0;
    currentQueryIndex = 0;

    saveStateToStorage(); // save current history
  }

  //
  // clear the current query
  //

  function clearCurrentQuery() {
    // don't clear the history if existing queries are already running
    if (cwQueryService.executingQuery.busy || pastQueries.length == 0)
      return;

    pastQueries.splice(currentQueryIndex, 1);
    if (currentQueryIndex >= pastQueries.length)
      currentQueryIndex = pastQueries.length - 1;

    lastResult.copyIn(pastQueries[currentQueryIndex]);

    saveStateToStorage(); // save current history
  }

  /**
   * Fast UUID generator, RFC4122 version 4 compliant.
   * @author Jeff Ward (jcward.com).
   * @license MIT license
   * @link http://stackoverflow.com/questions/105034/how-to-create-a-guid-uuid-in-javascript/21963136#21963136
   **/
  var UUID = (function () {
    var self = {};
    var lut = [];
    for (var i = 0; i < 256; i++) {
      lut[i] = (i < 16 ? '0' : '') + (i).toString(16);
    }
    self.generate = function () {
      var d0 = Math.random() * 0xffffffff | 0;
      var d1 = Math.random() * 0xffffffff | 0;
      var d2 = Math.random() * 0xffffffff | 0;
      var d3 = Math.random() * 0xffffffff | 0;
      return lut[d0 & 0xff] + lut[d0 >> 8 & 0xff] + lut[d0 >> 16 & 0xff] + lut[d0 >> 24 & 0xff] + '-' +
        lut[d1 & 0xff] + lut[d1 >> 8 & 0xff] + '-' + lut[d1 >> 16 & 0x0f | 0x40] + lut[d1 >> 24 & 0xff] + '-' +
        lut[d2 & 0x3f | 0x80] + lut[d2 >> 8 & 0xff] + '-' + lut[d2 >> 16 & 0xff] + lut[d2 >> 24 & 0xff] +
        lut[d3 & 0xff] + lut[d3 >> 8 & 0xff] + lut[d3 >> 16 & 0xff] + lut[d3 >> 24 & 0xff];
    }
    return self;
  })();

  //
  // cancelQuery - if a query is running, cancel it
  //
  function cancelQuery() {
    if (cwQueryService.currentQueryRequest != null) {
      var queryInFly = mnPendingQueryKeeper.getQueryInFly(cwQueryService.currentQueryRequest);
      queryInFly && queryInFly.canceler("test");

      // prepare cancel request
      var queryIdParam = cwConstantsService.queryIdParam + "=" + cwQueryService.currentQueryRequestID;
      var cancelQueryRequest = {
        url: cwConstantsService.activeRequestsURL + "?" + queryIdParam,
        method: "DELETE"
      };

      // submit request
      $http(cancelQueryRequest)
        .then(function success(resp) {
          },
          function error(resp) {
            logWorkbenchError("Error cancelling query: " + JSON.stringify(resp));
          });
    }
  }

  //
  // cancel a query - given its UUID
  //

  function cancelQueryById(request_id) {
    var cancelQueryRequest = {
      url: cwConstantsService.activeRequestsURL + '?request_id=' + request_id,
      method: 'DELETE'
    };

    return ($http(cancelQueryRequest));
  }

  //
  // we run queries many places, the following function calls $http to run
  // the query, and returns the promise so the caller can handle success/failure callbacks.
  // queryText - the query to run
  // is_user_query - with user queries, we need to
  //   1) set a client_context_id to allow the query to be cancelled
  //   2) transform responses to handle ints > 53 bits long?
  //   3) set cwQueryService.currentQueryRequestID and qwQueryRequest.currentQueryRequest
  //

  function executeQueryUtil(queryText, source, queryOptions, is_user_query, highPriority) {
    //console.log("Running query: " + queryText);
    var request = buildQueryRequest(queryText, source, is_user_query, queryOptions, highPriority);

    // if the request can't be built because the query is too big, return a dummy
    // promise that resolves immediately. This needs to follow the angular $http
    // promise, which supports .success and .error as well as .then

    if (!request) {
      var dummy = Promise.resolve({errors: "Query too long"});
      //dummy.success = function(fn) {/*nop*/ return(dummy);};
      //dummy.error = function(fn) {dummy.then(fn); return(dummy);};
      dummy.origThen = dummy.then;
      dummy.then = function (fn1, fn2) {
        dummy.origThen(fn1, fn2);
        return (dummy);
      };
      return (dummy);
    }

    return ($http(request));
  }

  function logWorkbenchError(errorText) {
    $http({
      url: "/logClientError",
      method: "POST",
      data: errorText,
    });
  }

  function buildQueryRequest(queryText, source, is_user_query, queryOptions, highPriority, queryContext) {

    //console.log("Building query: " + queryText);
    //
    // create a data structure for holding the query, and the credentials for any SASL
    // protected buckets
    //
    var priority = highPriority ? '-1' : '0';
    var extractedQuery = extractExplainPlanFormat(queryText);
    var planFormat = extractedQuery[0];
    queryText = extractedQuery[1];
    var queryData = {statement: queryText};

    // the server still answers a single real statement with the flat response
    if (cwQueryService.options.multi_statement) {
      queryData["multi-statement"] = true;
    }

    if (cwConstantsService.sendCreds) {
      var credArray = [];

      if (!cwQueryService.bucket_errors) for (var i = 0; i < cwQueryService.buckets.length; i++) {
        var pw = cwQueryService.buckets[i].password ? cwQueryService.buckets[i].password : "";
        credArray.push({user: "local:" + cwQueryService.buckets[i].id, pass: pw});
      }

      if (credArray.length > 0) {
        queryData.creds = credArray;
      }
    }
    //console.log("Creds was: " + JSON.stringify(queryData.creds));

    // are there options we need to add to the query request?

    if (queryOptions) {
      if (queryOptions.max_parallelism && queryOptions.max_parallelism.length > 0)
        queryData.max_parallelism = queryOptions.max_parallelism;

      if (queryOptions.scan_consistency)
        queryData.scan_consistency = queryOptions.scan_consistency;

      if (queryOptions.positional_parameters && queryOptions.positional_parameters.length > 0)
        queryData.args = queryOptions.positional_parameters;

      if (queryOptions.named_parameters)
        for (var i = 0; i < queryOptions.named_parameters.length; i++)
          queryData[queryOptions.named_parameters[i].name] = queryOptions.named_parameters[i].value;

      if(queryOptions.timings)
        queryData.profile = "timings"

      //console.log("Running query: " + JSON.stringify(queryData));
    }

    // if the user might want to cancel it, give it an ID

    if (is_user_query) {
      cwQueryService.currentQueryRequestID = UUID.generate();
      queryData.client_context_id = cwQueryService.currentQueryRequestID;
      queryData["optimized-logical-plan"] = true;
      queryData["plan-format"] = planFormat;
      queryData["max-warnings"] = cwConstantsService.maxWarnings;

      if (queryContext) { // query context has display name
        queryData["query_context"] = 'default:' + queryContext;
      }
    }
    // set the source if one has been provided, and we are >= 7.2 compat
    if (source && source.length > 0 && cwQueryService.atLeast72)
      queryData.source = source;

    //
    // build the query request
    //

    var queryRequest;
    var userAgent = 'Couchbase Query Workbench';
    if (mnPoolDefault.export.thisNode && mnPoolDefault.export.thisNode.version)
      userAgent += ' (' + mnPoolDefault.export.thisNode.version + ')';

    if (!_.isNumber(cwQueryService.options.query_timeout) || cwQueryService.options.query_timeout === 0) {
      cwQueryService.options.query_timeout = defaultProxyTimeout;
    }

    queryRequest = {
      url: cwConstantsService.queryURL,
      method: "POST",
      headers: {
        'Content-Type': 'application/json',
        'ns-server-proxy-timeout': cwQueryService.options.query_timeout * 1000,
        'ignore-401': 'true', 'CB-User-Agent': userAgent, 'Analytics-Priority': priority
      },
      data: queryData,
      mnHttp: {
        isNotForm: true,
        group: "global"
      },
      eventHandlers: {
        progress: function (e) {
          if (e.loaded > cwConstantsService.maxSizeForUI) {
            // show data too big error and cancel the query
            cancelQuery();
            finishQuery();
            cwQueryService.dataWIPTooBigForUI = true;
            cwQueryService.lastProgressResult = e.loaded;
          }
        }
      },
    };

    queryRequest.planFormat = planFormat;

    // if it's a userQuery, make sure to handle really long ints, and remember the
    // request in case we need to cancel

    if (is_user_query) {
      queryRequest.transformResponse = fixLongInts;
      cwQueryService.currentQueryRequest = queryRequest;
    }

    //
    // check the queryRequest to make sure it's not too big
    //

    if (cwConstantsService.maxRequestSize &&
      JSON.stringify(queryRequest).length >= cwConstantsService.maxRequestSize) {
      showErrorDialog("Query too large for GUI, try using CLI or REST API directly.")
      return (null);
    }

    //console.log("Built query: " + JSON.stringify(queryRequest));
    return (queryRequest);
  }

  //
  // convenience function to see if fields mentioned in a query are not found in the schema
  // for the buckets involved
  //

  function getProblemFields(fields) {
    var problem_fields = [];

    for (var f in fields) {
      var firstDot = f.indexOf(".");
      var bucketName = f.substring(0, firstDot);
      var fieldName = f.substring(firstDot + 1);
      //console.log("Checking field: " + f + ", bucket: " + bucketName);
      var bucket = _.find(cwQueryService.buckets, function (b) {
        return (b.id == bucketName);
      });
      if (bucket) {
        //console.log("  Got bucket: " + bucket + ", bucket schema: " + bucket.schema);
        if (bucket && bucket.schema.length > 0 && !isFieldNameInSchema(bucket.schema, fieldName)) {
          problem_fields.push({field: fieldName, bucket: bucket.id});
          //console.log("Field: " + fieldName + "is not o.k.");
        }
      }
    }

    return (problem_fields);
  }

  //
  // executeQuery
  //

  function executeQuery(queryText, userQuery, queryOptions, explainOnly, queryContext) {
    var newResult;
    var queryIsAdvise = /(?:^|;)\s*advise\b/mi.test(queryText);

    //console.log("Got query to execute: " + queryText);
    //logWorkbenchError("Got query to execute: " + queryText);

    // if the current query is part of the history,
    // or current query is "not yet run",
    // update the results from the history

    if ((currentQueryIndex < pastQueries.length && (lastResult.query !== void 0) &&
      lastResult.query.trim() === pastQueries[currentQueryIndex].query.trim()) ||
      (lastResult.status == newQueryTemplate.status)) {
      newResult = executingQueryTemplate.clone();
      newResult.query = lastResult.query.trim();
      newResult.queryContext = lastResult.queryContext;
      newResult.chart_options = lastResult.chart_options;
      pastQueries[currentQueryIndex] = newResult; // forget previous results
    }

      // otherwise, we have a new/edited query, so we create a new empty result
    // at the end of the query history

    else {
      newResult = executingQueryTemplate.clone();
      newResult.query = lastResult.query.trim();
      newResult.queryContext = lastResult.queryContext;
      newResult.chart_options = lastResult.chart_options;
      pastQueries.push(newResult);
      currentQueryIndex = pastQueries.length - 1; // after run, set current result to end
    }

    newResult.isAdviseQuery = queryIsAdvise;
    newResult.adviceText = "";
    newResult.adviceDetails = {current: [], recommended: []};

    // reset dataWIPTooBigForUI
    cwQueryService.dataWIPTooBigForUI = false;
    cwQueryService.lastProgressResult = 0;

    // don't allow multiple queries, as indicated by anything after a semicolon
    // we test for semicolons in either single or double quotes, or semicolons outside
    // of quotes followed by non-whitespace. That final one is group 1. If we get any
    // matches for group 1, it looks like more than one query.

    if (cwConstantsService.forbidMultipleQueries) {
      var matchNonQuotedSemicolons = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|(;\s*\S+)/ig;
      var semicolonCount = 0;

      var matchArray = matchNonQuotedSemicolons.exec(queryText);
      while (matchArray != null) {
        if (matchArray[1]) // group 1, a non-quoted semicolon with non-whitespace following
          semicolonCount++;
        matchArray = matchNonQuotedSemicolons.exec(queryText);
      }

      if (semicolonCount > 0) {
        newResult.status = "errors";
        newResult.data = {error: "Error, you cannot issue more than one query at once. Please remove all text after the semicolon closing the first query."};
        newResult.result = JSON.stringify(newResult.data);
        newResult.explainResult = newResult.data;
        newResult.explainResultText = newResult.result;
        lastResult.copyIn(newResult);
        saveStateToStorage(); // save current history
        return null;
      }
    }

    // don't run new queries if existing queries are already running
    if (cwQueryService.executingQuery.busy)
      return;

    cwQueryService.executingQuery.busy = true;
    lastResult.result = executingQueryTemplate.result;
    lastResult.data = executingQueryTemplate.data;
    lastResult.status = executingQueryTemplate.status;
    lastResult.resultSize = null;
    lastResult.resultCount = null;
    lastResult.processedObjects = null;
    lastResult.warningCount = null;
    lastResult.warnings = null;
    lastResult.limitedWarningsCount = null;
    lastResult.elapsedTime = null;
    lastResult.executionTime = null;
    lastResult.compileTime = null;
    lastResult.queueWaitTime = null;
    lastResult.metrics = null;
    lastResult.statements = null;

    var pre_post_ms = new Date().getTime(); // when did we start?

    //
    // if the query is not already an explain, run a version with explain to get the query plan
    //

    var queryIsExplain = /^\s*explain/gmi.test(queryText);
    var queryIsPrepare = /^\s*prepare/gmi.test(queryText);
    var explain_promise;

    // not for a batch: "explain " + the text would explain the first statement and run the rest
    if (!queryIsExplain && !queryIsPrepare && cwConstantsService.autoExplain
        && realStatementCount(queryText) <= 1) {

      newResult.explainDone = false;

      var explain_request = buildQueryRequest("explain " + queryText, queryEditorSource, false, false, queryContext);
      if (!explain_request) {
        newResult.result = '{"status": "Query Failed."}';
        newResult.data = {status: "Query Failed."};
        newResult.status = "errors";
        newResult.resultCount = 0;
        newResult.resultSize = 0;
        newResult.processedObjects = 0;
        newResult.warningCount = 0;
        newResult.queryDone = true;

        // can't recover from error, finish query
        lastResult.copyIn(newResult);
        finishQuery();
        return;
      }
      explain_promise = $http(explain_request)
        .then(function success(resp) {
            var data = resp.data, status = resp.status;

            // now check the status of what came back
            if (data && data.status == "success" && data.results && data.results.length > 0) {
              let lists = qwQueryPlanService.analyzeAnalyticsPlan(data.results[0].plan, null);
              newResult.explainResult =
                {
                  explain: data.results[0],
                  mode: "analytics",
                  analysis: lists,
                  plan_nodes: qwQueryPlanService.convertAnalyticsPlanToPlanNodes(data.results[0].plan, null, lists)
                };

              if (_.isArray(lists.warnings) && lists.warnings.length > 0) {
                newResult.limitedWarningsCount = lists.warnings.length;
                newResult.warnings = JSON.stringify(lists.warnings);
              }

              // let's check all the fields to make sure they are all valid
              var problem_fields = getProblemFields(newResult.explainResult.analysis.fields);
              if (problem_fields.length > 0)
                newResult.explainResult.problem_fields = problem_fields;
            } else if (data.errors) {
              newResult.explainResult = data.errors;
              newResult.explainResult.explain_query = explain_request.data.statement;
            } else
              newResult.explainResult = {'error': 'No server response for explain.'};

            newResult.explainDone = true;

            if (newResult.explainResult.explain)
              newResult.explainResultText = JSON.stringify(newResult.explainResult.explain, null, '  ');
            else
              newResult.explainResultText = JSON.stringify(newResult.explainResult, null, '  ');

            // if we're doing explain only, copy the explain results to the regular results as well

            if (explainOnly) {
              newResult.status = "Explain success";
              newResult.resultSize = null;
              newResult.data = newResult.explainResult;
              newResult.result = newResult.explainResultText;
            }

            // all done

            lastResult.copyIn(newResult);

            // if the query has run and finished already, mark everything as done
            if (newResult.queryDone || explainOnly) {
              finishQuery();
            }
          },
          /* error response from $http */
          function error(resp) {
            var data = resp.data, status = resp.status;
            //console.log("Explain error Data: " + JSON.stringify(data));
            //console.log("Request was: " + JSON.stringify(explain_request));

            //console.log("Explain error Status: " + JSON.stringify(status));
            //console.log("Explain error Headers: " + JSON.stringify(headers));

            if (data && _.isString(data)) {
              newResult.explainResult = {errors: data};
              newResult.explainResult.query_from_user = explain_request.data.statement;
            } else if (data && data.errors) {
              if (data.errors.length > 0)
                data.errors[0].query_from_user = explain_request.data.statement;
              newResult.explainResult = {errors: data.errors};
            } else {
              newResult.explainResult = {errors: "Unknown error getting explain plan"};
              newResult.explainResult.query_from_user = explain_request.data.statement;
            }

            newResult.explainDone = true;
            newResult.explainResultText = JSON.stringify(newResult.explainResult, null, '  ');

            // if we're doing explain only, copy the errors to the regular results as well

            if (explainOnly) {
              newResult.data = newResult.explainResult;
              newResult.result = newResult.explainResultText;
            }

            lastResult.copyIn(newResult);

            //console.log("Explain: " + newResult.explainResult);

            // if the query has run and finished already, mark everything as done
            if (newResult.queryDone || explainOnly) {
              newResult.status = "Explain error";
              finishQuery();
            }
          });

    }

    // if the query already was an explain query, mark the explain query as done
    else {
      newResult.explainDone = true;
      newResult.explainResult = {};
      newResult.explainResultText = "";
    }
    // a batch is explained by compiling it, which runs nothing and still reports the plans
    var compileOnly = false;
    if (explainOnly) {
      if (realStatementCount(queryText) > 1)
        compileOnly = true;
      else if (!queryIsExplain)
        queryText = addExplain(queryText);
    }

    //console.log("submitting query: " + JSON.stringify(cwQueryService.currentQueryRequest));

    //
    // Issue the request
    //

    newResult.queryDone = false;

    var request = buildQueryRequest(queryText, queryEditorSource, true, queryOptions, false, queryContext);

    if (!request) {
      newResult.result = '{"status": "Query Failed."}';
      newResult.data = {status: "Query Failed."};
      newResult.status = "errors";
      newResult.resultCount = 0;
      newResult.resultSize = 0;
      newResult.processedObjects = 0;
      newResult.warningCount = 0;
      newResult.queryDone = true;

      // make sure to only finish if the explain query is also done
      lastResult.copyIn(newResult);
      finishQuery();
      return;
    }
    if (compileOnly) {
      request.data["compile-only"] = true;
    }

    var promise = $http(request)
      // SUCCESS!
      .then(function success(resp) {
          // make sure to handle any processing errors
          try {
            var data = resp.data, status = resp.status;
            //        console.log("Success Data: " + JSON.stringify(data));
            //        console.log("Success Status: " + JSON.stringify(status));
            //        console.log("Success Headers: " + JSON.stringify(headers));
            //        console.log("Success Config: " + JSON.stringify(config));

            // make sure "data" is not an error we are reporting
            var failureRegex = /\{"status":\s".*"\}/ig;
            if (failureRegex.exec(data)) {
              newResult.result = data;
              newResult.data = data;
              newResult.status = "errors";
              newResult.resultCount = 0;
              newResult.resultSize = 0;
              newResult.processedObjects = 0;
              newResult.warningCount = 0;
              newResult.queryDone = true;

              // make sure to only finish if the explain query is also done
              lastResult.copyIn(newResult);
              finishQuery();
              return;
            }

            // the server answers a batch with one entry per statement instead of a flat result
            if (data && _.isArray(data.statements)) {
              // the request-level status stays "success" even when a statement failed
              var hasFailedStatement = _.some(data.statements, function (s) {
                return s.status && s.status !== "success";
              });
              newResult.status = hasFailedStatement ? partialSuccessStatus : data.status;
              newResult.statements = data.statements;

              // the warnings indicator reports these, tagged by statement; the results pane does not
              var statementWarnings = [];
              data.statements.forEach(function (s) {
                if (_.isArray(s.warnings))
                  s.warnings.forEach(function (warning) {
                    statementWarnings.push({statementId: s.statementId, warning: warning});
                  });
              });
              if (statementWarnings.length > 0) {
                newResult.warningCount = statementWarnings.length;
                newResult.limitedWarningsCount = statementWarnings.length;
                newResult.warnings = JSON.stringify(statementWarnings, null, 2);
              }

              // what each statement did; its plan and metrics are reported elsewhere
              var cleanedStatements = _.map(data.statements, function (s) {
                return {
                  statementId: s.statementId,
                  status: s.status,
                  results: s.results,
                  errors: s.errors
                };
              });

              var statementPlans = [];
              data.statements.forEach(function (s) {
                var plan = s.plans && s.plans.optimizedLogicalPlan;
                if (plan)
                  statementPlans.push({statementId: s.statementId, plan: plan});
              });
              if (statementPlans.length > 0)
                newResult.explainResultText = JSON.stringify(statementPlans, null, '  ');

              newResult.data = cleanedStatements;
              // an explain reports the plans it asked for, as a single-statement explain does
              newResult.result = (explainOnly || queryIsExplain) && statementPlans.length > 0
                ? newResult.explainResultText
                : angular.toJson(cleanedStatements, true);

              newResult.requestID = data.requestID;
              newResult.queryDone = true;

              if (newResult.explainDone) {
                lastResult.copyIn(newResult);
                finishQuery();
              }
              return;
            }

            var result; // hold the result, or a combination of errors and result
            var isEmptyResult = (!_.isArray(data.results) || data.results.length == 0);

            // empty result, fill it with errors if any
            if (isEmptyResult) {
              if (data.errors) {
                result = data.errors;
              } else {
                // otherwise show some context, make it obvious that results are empty
                result = {};
                result.results = data.results;
              }
            }
            // non-empty result: use it
            else
              result = data.results;

            if (data.warnings) {
              newResult.limitedWarningsCount = data.warnings.length;
            }
            // if we have results, but also errors, record them in the result's warning object
            if (data.warnings && data.errors)
              newResult.warnings = JSON.stringify(data.warnings, null, 2) + JSON.stringify(data.errors, null, 2);
            else if (data.warnings)
              // if we have results, but also errors, record them in the result's warning object
              newResult.warnings = JSON.stringify(data.warnings, null, 2);
            else if (data.errors)
              newResult.warnings = JSON.stringify(data.errors, null, 2);
            if (queryIsAdvise && data.errors && !newResult.adviceText)
              newResult.adviceText = formatErrorMessages(data.errors);
            if (data.status == "stopped") {
              result = {status: "Query stopped on server."};
            }

            // if we got no metrics, create a dummy version

            if (!data.metrics) {
              data.metrics = {
                elapsedTime: 0.0,
                executionTime: 0.0,
                resultCount: 0,
                resultSize: "0",
                processedObjects: 0,
                warningCount: 0
              }
            }

            newResult.status = data.status;
            newResult.elapsedTime = data.metrics.elapsedTime;
            newResult.executionTime = data.metrics.executionTime;
            newResult.compileTime = data.metrics.compileTime;
            newResult.metrics = data.metrics;
            newResult.resultCount = data.metrics.resultCount;
            newResult.processedObjects = data.metrics.processedObjects;
            newResult.queueWaitTime = data.metrics.queueWaitTime;
            newResult.warningCount = data.metrics.warningCount;
            if (data.metrics.mutationCount)
              newResult.mutationCount = data.metrics.mutationCount;
            newResult.resultSize = data.metrics.resultSize;
            if (data.rawJSON)
              newResult.result = js_beautify(data.rawJSON, {"indent_size": 2});
            else
              newResult.result = angular.toJson(result, true);
            newResult.data = result;
            if (queryIsAdvise) {
              const adviceDetails = extractIndexAdviceDetails(result);
              newResult.adviceDetails = adviceDetails;
              if (!newResult.adviceText && (adviceDetails.current.length || adviceDetails.recommended.length))
                newResult.adviceText = adviceDetails.recommended.concat(adviceDetails.current).join("\n");
              newResult.isAdviseQuery = true;
              if (!newResult.adviceText && data.status && data.status !== "success")
                newResult.adviceText = "Index Advisor failed: " + data.status;
            }

            var isJsonPlan = request.planFormat === "json";
            var plan = "";
            if (data.plans && data.plans.optimizedLogicalPlan) {
              plan = data.plans.optimizedLogicalPlan;
              newResult.explainResultText = plan;
            }
            if (isJsonPlan) {
              cwQueryService.planFormat = "json";
              newResult.explainResultText = JSON.stringify(plan, null, '  ');
              // convert plan format to QueryPlanService expected format
              var stringPlan = JSON.stringify(plan);
              stringPlan = stringPlan.replace(/\"operator\":/g, '"#operator":');
              plan = JSON.parse(stringPlan, null, '  ');
              var planEntities = qwQueryPlanService.analyzeAnalyticsPlan(plan, null);
              var planNodes = qwQueryPlanService.convertAnalyticsPlanToPlanNodes(plan, null, planEntities);
              newResult.explainResult = {explain: plan, mode: "analytics", analysis: planEntities, plan_nodes: planNodes};
            } else {
              cwQueryService.planFormat = "text";
              cwQueryService.selectTab(5);
            }

            if (explainOnly || queryIsExplain) {
              newResult.result = isJsonPlan ? newResult.explainResultText : "";
            }
            newResult.requestID = data.requestID;

            // did we get query timings in the result? If so, update the plan

            if (data.profile && data.profile.executionTimings) {
              let lists = qwQueryPlanService.analyzeAnalyticsPlan(data.profile.executionTimings, null);
              newResult.explainResult =
                {
                  explain: data.profile.executionTimings,
                  mode: "analytics",
                  analysis: lists,
                  plan_nodes: qwQueryPlanService.convertAnalyticsPlanToPlanNodes(data.profile.executionTimings, null, lists)
                  /*,
                    buckets: cwQueryService.buckets,
                    tokens: cwQueryService.autoCompleteTokens*/
                };
              newResult.explainResultText = JSON.stringify(newResult.explainResult.explain, null, '  ');

              // let's check all the fields to make sure they are all valid
              var problem_fields = getProblemFields(newResult.explainResult.analysis.fields);
              if (problem_fields.length > 0)
                newResult.explainResult.problem_fields = problem_fields;
            }

            newResult.queryDone = true;

            // if this was an explain query, change the result to show the
            // explain plan

            if (queryIsExplain && cwConstantsService.autoExplain) {
              let lists = qwQueryPlanService.analyzeAnalyticsPlan(data.results[0].plan, null);
              newResult.explainResult =
                {
                  explain: data.results[0],
                  mode: "analytics",
                  analysis: lists,
                  plan_nodes: qwQueryPlanService.convertAnalyticsPlanToPlanNodes(data.results[0].plan, null, lists)
                  /*,
                    buckets: cwQueryService.buckets,
                    tokens: cwQueryService.autoCompleteTokens*/
                };
              newResult.explainResultText = JSON.stringify(newResult.explainResult.explain, null, '  ');
              cwQueryService.selectTab(4); // make the explain visible
            }

            // make sure to only finish if the explain query is also done
            if (newResult.explainDone) {
              //console.log("Query done, got explain: " + newResult.explainResultText);

              lastResult.copyIn(newResult);
              finishQuery();
            }
          }
            // got some error in processing
          catch (e) {
            newResult.result = '{\n  "status": "Internal Query Processing Error."\n}';
            newResult.data = {status: "Query Failed."};
            console.log("Internal query processing error: " + JSON.stringify(e))
            newResult.status = "errors";
            newResult.resultCount = 0;
            newResult.resultSize = 0;
            newResult.processedObjects = 0;
            newResult.warningCount = 0;
            newResult.queryDone = true;

            // make sure to only finish if the explain query is also done
            lastResult.copyIn(newResult);
            finishQuery();
            return;
          }
        },
        /* error response from $http */
        function error(resp) {
          var data = resp.data, status = resp.status;
          //      console.log("Error Data: " + JSON.stringify(data));
          //      console.log("Request was: " + JSON.stringify(request));
          //      console.log("Error Status: " + JSON.stringify(status));
          //      console.log("Error Headers: " + JSON.stringify(headers));
          //console.log("Error Config: " + JSON.stringify(config));

          // if we don't get query metrics, estimate elapsed time
          if (!data || !data.metrics) {
            var post_ms = new Date().getTime();
            newResult.elapsedTime = (post_ms - pre_post_ms) + "ms";
            newResult.executionTime = newResult.elapsedTime;
          }

          // no result at all? failure
          if (data === undefined) {
            newResult.result = '{"status": "Failure contacting server."}';
            newResult.data = {status: "Failure contacting server."};
            newResult.status = "errors";
            newResult.resultCount = 0;
            newResult.resultSize = 0;
            newResult.processedObjects = 0;
            newResult.warningCount = 0;
            newResult.queryDone = true;
            if (queryIsAdvise) {
              newResult.isAdviseQuery = true;
              newResult.adviceText = "Index Advisor failed: Failure contacting server.";
              newResult.adviceDetails = {current: [], recommended: []};
            }

            // make sure to only finish if the explain query is also done
            if (newResult.explainDone) {
              lastResult.copyIn(newResult);
              // when we have errors, don't show theh plan tabs
              if (cwQueryService.isSelected(4) || cwQueryService.isSelected(5))
                cwQueryService.selectTab(1);
              finishQuery();
            }
            return;
          }

          // data is null? query interrupted
          if (data === null) {
            newResult.result = '{"status": "Query interrupted."}';
            newResult.data = {status: "Query interrupted."};
            newResult.status = "errors";
            newResult.resultCount = 0;
            newResult.resultSize = 0 || cwQueryService.lastProgressResult;
            newResult.processedObjects = 0;
            newResult.warningCount = 0;
            newResult.queryDone = true;
            if (cwQueryService.isDataWIPTooBigForUI()) {
              newResult.tooBigForUI = true;
            }
            if (queryIsAdvise) {
              newResult.isAdviseQuery = true;
              newResult.adviceText = "Index Advisor failed: Query interrupted.";
              newResult.adviceDetails = {current: [], recommended: []};
            }

            // make sure to only finish if the explain query is also done
            if (newResult.explainDone) {
              lastResult.copyIn(newResult);
              // when we have errors, don't show theh plan tabs
              if (cwQueryService.isSelected(4) || cwQueryService.isSelected(5))
                cwQueryService.selectTab(1);
              finishQuery();
            }
            return;
          }

          // result is a string? it must be an error message
          if (_.isString(data)) {
            newResult.data = {status: status, message: data};
            if (status && status === 504) {
              newResult.data.status_detail =
                "The Analytics workbench only supports queries running for " + cwQueryService.options.query_timeout
                + " seconds. This value can be changed in the preferences dialog. You can also use cbq from the " +
                "command-line for longer running queries.";
            }

            newResult.result = JSON.stringify(newResult.data, null, '  ');
            newResult.status = "errors";
            newResult.queryDone = true;
            if (queryIsAdvise) {
              newResult.isAdviseQuery = true;
              newResult.adviceText = formatErrorMessages(newResult.data);
              newResult.adviceDetails = {current: [], recommended: []};
            }

            // make sure to only finish if the explain query is also done
            if (newResult.explainDone) {
              lastResult.copyIn(newResult);
              // when we have errors, don't show theh plan tabs
              if (cwQueryService.isSelected(4) || cwQueryService.isSelected(5))
                cwQueryService.selectTab(1);
              finishQuery();
            }
            return;
          }

          if (data.errors) {
            if (_.isArray(data.errors) && data.errors.length >= 1) {
              if (userQuery)
                data.errors[0].query_from_user = userQuery;
              //data.errors[0].query_with_limit = queryText;
            }
            newResult.data = data.errors;
            newResult.result = JSON.stringify(data.errors, null, '  ');
          }
          if (queryIsAdvise) {
            newResult.isAdviseQuery = true;
            if (data && data.errors)
              newResult.adviceText = formatErrorMessages(data.errors);
            else if (data && data.status)
              newResult.adviceText = "Index Advisor failed: " + data.status;
            else
              newResult.adviceText = "Index Advisor failed.";
            newResult.adviceDetails = {current: [], recommended: []};
          }

          if (status)
            newResult.status = status;
          else
            newResult.status = "errors";

          if (data.metrics) {
            newResult.elapsedTime = data.metrics.elapsedTime;
            newResult.executionTime = data.metrics.executionTime;
            newResult.compileTime = data.metrics.compileTime;
            newResult.metrics = data.metrics;
            newResult.resultCount = data.metrics.resultCount;
            if (data.metrics.mutationCount)
              newResult.mutationCount = data.metrics.mutationCount;
            newResult.resultSize = data.metrics.resultSize;
            newResult.processedObjects = data.metrics.processedObjects;
            newResult.queueWaitTime = data.metrics.queueWaitTime;
            if (data.metrics.warningCount)
              newResult.warningCount = data.metrics.warningCount;
          }

          if (data.requestID)
            newResult.requestID = data.requestID;

          newResult.queryDone = true;

          // make sure to only finish if the explain query is also done
          if (newResult.explainDone) {
            lastResult.copyIn(newResult);
            // when we have errors, don't show theh plan tabs
            if (cwQueryService.isSelected(4) || cwQueryService.isSelected(5))
              cwQueryService.selectTab(1);
            finishQuery();
          }
        });

    return (promise);

  }

  //
  // whenever a query finishes, we need to set the state to indicate teh query
  // is not longer running.
  //

  function finishQuery() {
    saveStateToStorage();                       // save the state
    cwQueryService.currentQueryRequest = null;  // no query running
    cwQueryService.executingQuery.busy = false; // enable the UI
  }

  //
  // whenever the system changes, we need to update the list of valid buckets
  //

  $rootScope.$on("bucketUriChanged", updateBuckets);
  $rootScope.$on("pollAnalyticsShadowingStats", pollAnalyticsShadowingStats);

  function updateBuckets(event, data) {
    validateCbasService.checkLiveness(updateBucketsCallback);
  }

  function updateBucketsCallback() {
    let expansionState = null;
    try {
      expansionState = saveExpansionState();
    } catch (error) {
      expansionState = null;
    }

    cwQueryService.loadingBuckets = true;
    
    // Use catalog-aware query for EA 2.2.0+
    var atLeast220 = isAtLeastEA220();
    var queryText = atLeast220
      ? cwConstantsService.keyspaceQuery220
      : cwConstantsService.keyspaceQuery;

    // MDB doesn't like the ugly whitespace in the metadata query, normalize it now
    queryText = queryText.replace(/[ \n]+/g,' ');
    // run a query to get the dataverse, link, and dataset info from Metadata
    executeQueryUtil(queryText, uiInsightsSource, null, false, true)
        .then(function (resp) {
        processMetadataQueryResult(resp.data);
        return validateCbasService.userHasAnyBuckets() ? getClusterBuckets() : null;
      })
      .then(function (resp) {
        if (resp) {
          processClusterBuckets(resp.data);
        }
        return getAnalyticsShadowingStats(true);
      })
      .catch(function (err) {
        console.error("Error: ", err);
        var error = "Failed to fetch server metadata.";
        error = error + "<br>Try refreshing to fetch the metadata.";
        cwQueryService.buckets.length = 0;
        cwQueryService.shadows.length = 0;
        cwQueryService.clusterBuckets.length = 0;
        cwQueryService.dataverses.length = 0;
        cwQueryService.databaseNames.length = 0;
        cwQueryService.scopeNames.length = 0;
        cwQueryService.dataverse_links = {};
        cwQueryService.autoCompleteTokens = {};
        cwQueryService.bucket_errors = error;
        logWorkbenchError(error);
      })
      .finally(function () {
        if (expansionState) {
          try {
            restoreExpansionState(expansionState);
          } catch (error) {
          }
        }
        cwQueryService.loadingBuckets = false;
      });

    // we need more details about links, however, so use the REST API to get that also
     $http({
       url: "/_p/cbas/api/v1/link",
       headers: {'Content-Type': 'application/json', 'ignore-401': 'true', 'Analytics-Priority': '-1'},
       method: "GET",
     }).then(function success(resp) {
       if (resp && resp.data && _.isArray(resp.data)) {
         cwQueryService.links = resp.data;
         //console.log(resp.data);
       } else
         cwQueryService.links = [];
     });
  }

  function saveExpansionState() {
    const state = {
      databases: {},
      dataverses: {},
      shadows: {},
      views: {}
    };

    // Save database expansion states
    cwQueryService.databases.forEach(database => {
      if (database.expanded !== undefined && database.DatabaseName) {
        state.databases[database.DatabaseName] = database.expanded;
      }
    });

    // Save dataverse expansion states
    cwQueryService.dataverses.forEach(dataverse => {
      if (dataverse.expanded !== undefined && dataverse.DatabaseName && dataverse.DataverseName) {
        const key = `${dataverse.DatabaseName}.${dataverse.DataverseName}`;
        state.dataverses[key] = dataverse.expanded;
      }
    });

    // Save shadow (dataset) expansion states
    cwQueryService.shadows.forEach(shadow => {
      if (shadow.expanded !== undefined && shadow.DatabaseName && shadow.DataverseName && shadow.id) {
        const key = `${shadow.DatabaseName}.${shadow.DataverseName}.${shadow.id}`;
        state.shadows[key] = shadow.expanded;
      }
    });

    // Save view expansion states - views are nested in dataverses
    cwQueryService.dataverses.forEach(dataverse => {
      if (dataverse.views) {
        dataverse.views.forEach(view => {
          if (view.expanded !== undefined && view.DatabaseName && view.DataverseName && view.id) {
            const key = `${view.DatabaseName}.${view.DataverseName}.${view.id}`;
            state.views[key] = view.expanded;
          }
        });
      }
    });

    return state;
  }

  function restoreExpansionState(state) {
    // Restore database expansion states
    cwQueryService.databases.forEach(database => {
      if (state.databases.hasOwnProperty(database.DatabaseName)) {
        database.expanded = state.databases[database.DatabaseName];
      }
    });

    // Restore dataverse expansion states
    cwQueryService.dataverses.forEach(dataverse => {
      const key = `${dataverse.DatabaseName}.${dataverse.DataverseName}`;
      if (state.dataverses.hasOwnProperty(key)) {
        dataverse.expanded = state.dataverses[key];
      }
    });

    // Restore shadow (dataset) expansion states
    cwQueryService.shadows.forEach(shadow => {
      const key = `${shadow.DatabaseName}.${shadow.DataverseName}.${shadow.id}`;
      if (state.shadows.hasOwnProperty(key)) {
        shadow.expanded = state.shadows[key];
      }
    });

    // Restore view expansion states
    cwQueryService.dataverses.forEach(dataverse => {
      if (dataverse.views) {
        dataverse.views.forEach(view => {
          const key = `${view.DatabaseName}.${view.DataverseName}.${view.id}`;
          if (state.views.hasOwnProperty(key)) {
            view.expanded = state.views[key];
          }
        });
      }
    });
  }

  function processMetadataQueryResult(data) {
    // initialize the data structure for holding all the buckets and shadows
    cwQueryService.buckets.length = 0;
    cwQueryService.shadows.length = 0;
    cwQueryService.dataverses.length = 0;
    cwQueryService.databases.length = 0;
    cwQueryService.databaseNames.length = 0;
    cwQueryService.filteredDatabaseNames.length = 0;
    cwQueryService.scopeNames.length = 0;
    cwQueryService.clusterBuckets.length = 0;
    cwQueryService.bucket_errors = null;
    cwQueryService.bucket_names.length = 0;
    cwQueryService.dataverse_links = {};
    Object.keys(cwQueryService.filteredScopes).forEach(key => delete cwQueryService.filteredScopes[key]);
    cwQueryService.global_links = [];
    cwQueryService.catalogs = [];
    // thanks to an 'order by' clause, we can count on the dataverses to show up first, then links, then datasets
    if (data && data.results) {
      for (var i = 0; i < data.results.length; i++) {
        var record = data.results[i];
        if (record.isDatabase) {
          record.databaseDisplayName = record.DatabaseName;
          record.databaseQueryName = '`' + record.DatabaseName + '`';
          cwQueryService.databases.push(record);
          cwQueryService.databaseNames.push(record.databaseDisplayName);
          if (cwQueryService.filteredScopes[record.DatabaseName]) {
            cwQueryService.filteredScopes[record.DatabaseName].length = 0; // Clear the array if it exists
          } else {
            cwQueryService.filteredScopes[record.DatabaseName] = []; // Initialize the array if not allocated
          }
          addToken(record.databaseQueryName, "database");
        }
        if (record.isDataverse) {
          record.multiPartName = record.DataverseName.indexOf('/') >= 0;
          record.dataverseDisplayName = record.DataverseName.split('/').join('.');
          record.dataverseQueryName = '`' + record.DataverseName.split('/').join('`.`') + '`';
          cwQueryService.dataverses.push(record);
          cwQueryService.scopeNames.push(record.dataverseDisplayName);
          cwQueryService.dataverse_links[record.DataverseName] = []; // list of links
          if (!cwQueryService.filteredDatabaseNames.includes(record.DatabaseName)) {
            if (record.DatabaseName === cwConstantsService.defaultQueryContextDatabase) {
              // treat Default specially, since it is the default query context, we want it to be first
              cwQueryService.filteredDatabaseNames.unshift(record.DatabaseName);
            } else {
              cwQueryService.filteredDatabaseNames.push(record.DatabaseName);
            }
          }
          // Filter scopes based on the selected database
          if (record.DatabaseName === cwConstantsService.defaultQueryContextDatabase
              && record.DataverseName === cwConstantsService.defaultQueryContextScope) {
            // treat Default specially, since it is the default query context, we want it to be first
            cwQueryService.filteredScopes[record.DatabaseName].unshift(record.DataverseName);
          } else {
            cwQueryService.filteredScopes[record.DatabaseName].push(record.DataverseName);
          }
        }

        // links
        else if (record.isLink && record.DataverseName) {
          var linkType = (!record.LinkType || record.LinkType == "COUCHBASE") ? "INTERNAL" : "EXTERNAL";
          var dataverse = cwQueryService.dataverses.find(dv => dv.DataverseName == record.DataverseName);
          var theLink = {LinkName: record.Name, DVName: record.DataverseName, LinkType: linkType,
            IsActive: record.IsActive, extLinkType: record.LinkType, dataverse: dataverse};
          if (theLink.LinkType === "EXTERNAL") theLink.IsActive = true; // external links can't be unlinked
          // make sure the link has a known dataverse, to avoid problem from MB-46165
          if (cwQueryService.dataverse_links[record.DataverseName])
            cwQueryService.dataverse_links[record.DataverseName].push(theLink);
          addToken(record.Name, "link");
        } else if (record.isLink && !record.DataverseName) {
          // global links
          var linkType = (!record.LinkType || record.LinkType == "COUCHBASE") ? "INTERNAL" : "EXTERNAL";
          theLink = {
            LinkName: record.Name, LinkType: linkType,
            IsActive: record.IsActive, extLinkType: record.LinkType
          };
          if (theLink.LinkType === "EXTERNAL" && theLink.extLinkType !== "KAFKA") theLink.IsActive = true; // external links can't be unlinked
          cwQueryService.global_links.push(theLink)
          addToken(record.Name, "link");
        }
        // catalogs
        else if (record.isCatalog) {
          var catalog = {
            CatalogName: record.CatalogName,
            CatalogType: record.CatalogType,
            CatalogSource: record.CatalogSource,
            LinkName: record.LinkName,
            // the property is stored as a string; treat anything but "true" as not vending
            VendedCredentials: String(record.VendedCredentials).toLowerCase() === "true"
          };
          cwQueryService.catalogs.push(catalog);
          addToken(record.CatalogName, "catalog");
        }
        // datasets
        else if (record.isDataset) {
          record.expanded = true;
          if (record.DatasetType === "INTERNAL") {
            record.external = false;
            record.remaining = cwQueryService.datasetUnknownState;
            constructIndexesKeys(record);
            addToken(record.id, "collection");
          } else if (record.DatasetType === "EXTERNAL") {
            record.external = true;
            record.remaining = cwQueryService.externalDatasetState;
            parseExternalDetails(record);
            addToken(record.id, "collection");
          } else if (record.DatasetType === "VIEW") {
            // views are part of a dataverse but not a link
            var dataverse = cwQueryService.dataverses.find(dv => dv.DataverseName == record.DataverseName);
            dataverse.views = dataverse.views || [];
            dataverse.views.push(record);
            record.external = false;
            record.view = true;
            addToken(record.id, "view");
          }
          record.multiPartName = record.DataverseName.indexOf('/') >= 0;
          record.databaseDisplayName = record.DatabaseName;
          record.databaseQueryName = '`' + record.DatabaseName + '`';
          record.dataverseDisplayName = record.DataverseName.split('/').join('.');
          record.dataverseQueryName = '`' + record.DataverseName.split('/').join('`.`') + '`';
          cwQueryService.shadows.push(record);

          // every non-view dataset is part of a dataverse, but it can use a link from another
          // dataverse. Thus we must keep track of all the links used by any dataset in
          // the dataverse, even if the link is in another dataverse.
          // if (record.DatasetType != "VIEW") {
          //   var theLink = cwQueryService.dataverse_links[record.DataverseName]
          //       .find(link => link.LinkName == record.LinkName && link.DVName == record.linkDataverseName);
          //   if (theLink == null && record.linkDataverseName) { // link isn't recorded in this dataverse yet, look for it in link's dataverse
          //     theLink = cwQueryService.dataverse_links[record.linkDataverseName].find(link => link.LinkName == record.LinkName);
          //     if (theLink)
          //       cwQueryService.dataverse_links[record.DataverseName].push(theLink)
          //   } else if (!record.linkDataverseName) {
          //     theLink = cwQueryService.global_links.find(link => link.LinkName === record.LinkName)
          //   }
          //   // be able to access the link from the shadow record
          //   record.link = theLink;
          //   theLink.remaining = record.remaining;
          // }
        } else if (record.isGlobalLinks) {
          cwQueryService.globalLinks = true
        }
      }
    }

    // put the fully qualified datasets in as auto-completion
    cwQueryService.shadows.forEach(shadow => addToken(shadow.databaseQueryName + '.' + shadow.dataverseQueryName + '.`' + shadow.id + '`',"path"));
    // we want the Local scope to always come first in each scope
    for (var dataverseName in cwQueryService.dataverse_links) {
      var links = cwQueryService.dataverse_links[dataverseName];
      links.sort((a,b) => {
        if (!a.LinkName || a.LinkName == "Local") return -1;
        else if (!b.LinkName || b.LinkName == "Local") return 1;
        else return a.LinkName.localeCompare(b.LinkName)
      });
    }
    refreshAutoCompleteArray();
    // the reloaded collections take the snapshot on screen at once, rather than reading as unknown
    // until the next full answer; one it does not list, newly created say, is unknown until then
    if (lastFullStats) {
      updateDatasetShadowingProgress(lastFullStats);
    }
  }

  function processClusterBuckets(data) {
    for (var i = 0; i < data.length; i++) {
      var bucketName = data[i].name;
      cwQueryService.clusterBuckets.push(bucketName);
    }
  }

  const indexKeySeparator = ", ";
  // labels the fields carried by the index but not searchable, so they are told apart from the search keys
  const indexIncludeLabel = "include";

  // renders an index's fields as "(embedding) include (name, city)"
  function formatIndexKeys(keys, includeKeys) {
    if (keys.length === 0) {
      return "";
    }
    let display = "(" + keys.join(indexKeySeparator) + ")";
    if (includeKeys.length > 0) {
      display += " " + indexIncludeLabel + " (" + includeKeys.join(indexKeySeparator) + ")";
    }
    return display;
  }

  function constructIndexesKeys(dataset) {
    if (dataset.indexes && dataset.indexes.length > 0) {
      for (var i = 0; i < dataset.indexes.length; i++) {
        var idx = dataset.indexes[i];
        idx.keys = [];
        for (var j = 0; j < idx.SearchKey.length; j++) {
          let searchPath = idx.SearchKey[j].join('.'); // each SearchKey element is array of path elements
          if (idx.SearchKeyType) {
            idx.keys.push(searchPath + ":" + idx.SearchKeyType[j]);
          } else {
            idx.keys.push(searchPath);
          }
        }
        // alternately, array indexes are described in SearchKeyElements, an array of either:
        // - an array of path elements, or,
        // - an object containing UnnestList and ProjectList
         for (let i = 0; i < idx.SearchKeyElements?.length || 0; i++) {
           let ske = idx.SearchKeyElements[i];
           // regular field
           if (Array.isArray(ske)) {
             let searchPath = ske.join('.');
             if (idx.SearchKeyType?.[i]) {
               searchPath += ":" + idx.SearchKeyType[i];
             }
             idx.keys.push(searchPath);
           }
           // array indexes
           else if (ske.UnnestList) {
             // unnestList is an array of search paths, because unnest can be nested
             let innerElements = [];
             ske.UnnestList.forEach(inner => {innerElements.push(inner.join('.'))});
             let unnestList = innerElements.join('; '); // separate nested paths with ;

             // if we have projectList, it is an array of path expressions, each an array of arrays of strings
             if (ske.ProjectList) {
               let projectListFields = [];
               for (let pi = 0; pi < ske.ProjectList.length; pi++) {
                 let arrayFieldName = ske.ProjectList[pi].join('.');
                 if (idx.SearchKeyType?.[i]?.[pi]) {
                   arrayFieldName += ":" + idx.SearchKeyType[i][pi];
                 }
                 projectListFields.push(arrayFieldName);
               }
               idx.keys.push(`unnest(${unnestList}[${projectListFields.join(', ')}])`);
             }
             // if no projectList, get the single type from the SearchKeyType
             else {
               idx.keys.push(`unnest(${unnestList}:${idx.SearchKeyType[i]})`);
             }
           }
        }
        // each IncludeFields element is an array of path elements
        idx.includeKeys = (idx.IncludeFields || []).map(field => field.join('.'));
        idx.keysDisplay = formatIndexKeys(idx.keys, idx.includeKeys);
      }
    }
  }

  function parseExternalDetails(dataset) {
    if (dataset.externalDetails && dataset.externalDetails.length > 0) {
      for (let i = 0; i < dataset.externalDetails.length; i++) {
        const property = dataset.externalDetails[i];
        // the external property 'name' should be renamed 'LinkName'
        // and likewise 'dataverse' should be 'linkDataverseName'
        switch (property.Name) {
          case 'name': property.Name = 'LinkName'; break;
          case 'dataverse': property.Name = 'linkDataverseName'; break;
        }

        dataset[property.Name] = property.Value;
      }
    }
  }

  function extractExplainPlanFormat(queryText) {
    var planFormat = explainJsonFormat;
    var explainIndex = getExplainIndex(queryText);
    if (explainIndex >= 0) {
      if (hasPlanFormat(queryText, explainIndex, explainJsonFormat)) {
        queryText = removeExplainPlanFormat(queryText, explainIndex, explainJsonFormat);
      } else if (hasPlanFormat(queryText, explainIndex, explainTextFormat)) {
        queryText = removeExplainPlanFormat(queryText, explainIndex, explainTextFormat);
        planFormat = queryApiTextPlanFormat;
      }
    }
    return [planFormat, queryText];
  }

  function getExplainIndex(queryText) {
    var statements = queryText.split(";");
    for (var i = 0; i < statements.length; i++) {
      var statement = statements[i].trim();
      if (statement.length === 0) {
        continue;
      }
      if (!isAllowedMultiStatement(statement)) {
        var match = /^\s*explain/gmi.exec(statement);
        if (match) {
          return queryText.indexOf(statement);
        }
      }
    }
    return -1;
  }

  function addExplain(queryText) {
    var statements = queryText.split(";");
    for (var i = 0; i < statements.length; i++) {
      var statement = statements[i].trim();
      if (statement.length === 0) {
        continue;
      }
      if (!isAllowedMultiStatement(statement)) {
        queryText = queryText.replace(statement, "explain " + statement);
        break;
      }
    }
    return queryText;
  }

  function addAdvise(queryText) {
    var statements = queryText.split(";");
    for (var i = 0; i < statements.length; i++) {
      var statement = statements[i].trim();
      if (statement.length === 0) {
        continue;
      }
      if (!isAllowedMultiStatement(statement)) {
        queryText = queryText.replace(statement, "advise " + statement);
        break;
      }
    }
    return queryText;
  }

  function realStatementCount(queryText) {
    return queryText.split(";").filter(function (statement) {
      var trimmed = statement.trim();
      return trimmed.length > 0 && !isAllowedMultiStatement(trimmed);
    }).length;
  }

  function hasPlanFormat(queryText, explainIndex, format) {
    return queryText.toLowerCase().indexOf(format, explainIndex) === explainIndex + planFormatStartIndex;
  }

  function removeExplainPlanFormat(queryText, explainIndex, format) {
    return queryText.substring(0, explainIndex) + " explain " + queryText.substring(explainIndex + planFormatStartIndex + format.length);
  }

  function isAllowedMultiStatement(statement) {
    var statementLowerCase = statement.toLowerCase();
    return _.startsWith(statementLowerCase, "use ") || _.startsWith(statementLowerCase, "set ");
  }

  function pollAnalyticsShadowingStats() {
    getAnalyticsShadowingStats(false);
  }

  // Each poll sends one request, shaped to what the workbench shows (MB-75612). The whole catalogue
  // is fetched every FULL_STATUS_INTERVAL, and that one answer is the snapshot every figure on screen
  // comes from: each collection's status, lag and progress, each link's roll-up and the
  // furthest-behind list, all replaced together, so no two of them ever show different moments
  // (MB-76050). In between, a filtered request for the collections the user has opened refreshes
  // only how fast they are taking updates, which no other panel shows. The full request asks for
  // the sparse form (MB-76047), which lists only the collections that are not caught up, so that
  // its size does not grow with the catalogue; a server without it answers in full.
  var FULL_STATUS_INTERVAL = 30000;
  var lastFullStatus = 0;
  // the collections of the last full answer, which the furthest-behind list is ranked from
  var lastFullStats = null;
  var FAILURES_BEFORE_ERROR = 3;
  // after a 403, ask again only this often, in case the user's privileges change
  var FORBIDDEN_RETRY_INTERVAL = 60000;
  var lastStatusAttempt = 0;

  function getAnalyticsShadowingStats(force, view) {
    if (!validateCbasService.canAccessStats() || (cwQueryService.fetchingStats && !force)) {
      return;
    }
    if (cwQueryService.ingestionStatus.forbidden && !force &&
        Date.now() - lastStatusAttempt < FORBIDDEN_RETRY_INTERVAL) {
      return;
    }
    view = view || chooseStatusView(force);
    if (!view) {
      return;
    }
    cwQueryService.fetchingStats = true;
    lastStatusAttempt = Date.now();
    var stats = getAnalyticsStats(view.params);
    if (stats) stats.then(function (resp) {
      var status = readIngestionStatus(resp.data);
      statusSucceeded(view, status);
      applyStatusView(view, status.json);
    }, function (resp) {
      statusFailed(readIngestionStatusError(resp));
    }).finally(function () {
      cwQueryService.fetchingStats = false;
    });
  }

  // The one place that knows the shape of a successful response beyond its links: MB-75895's
  // stale marker and asOf time, which may come on the response or on each link. asOf is read as
  // ms since the epoch, or as anything Date.parse accepts.
  function readIngestionStatus(json) {
    json = (json && typeof json === "object") ? json : {};
    var links = Array.isArray(json.links) ? json.links : [];
    var stale = json.stale === true;
    var asOf = toEpochMillis(json.asOf);
    links.forEach(function (link) {
      stale = stale || link.stale === true;
      var linkAsOf = toEpochMillis(link.asOf);
      if (linkAsOf !== null && (asOf === null || linkAsOf < asOf)) {
        asOf = linkAsOf;   // the oldest figures on screen are the ones to date
      }
    });
    return {json: json, links: links, stale: stale, asOf: asOf};
  }

  // And the one place that knows the shape of a failure: the HTTP status, and the standard
  // errors[].code/msg body when the server sends one.
  function readIngestionStatusError(resp) {
    resp = resp || {};
    var error = {status: typeof resp.status === "number" ? resp.status : -1, message: null};
    var data = resp.data;
    if (data && Array.isArray(data.errors) && data.errors.length && data.errors[0].msg) {
      error.message = String(data.errors[0].msg);
    }
    return error;
  }

  function toEpochMillis(value) {
    if (typeof value === "number" && isFinite(value) && value > 0) {
      return value;
    }
    if (typeof value === "string" && value.length) {
      var millis = Date.parse(value);
      return isNaN(millis) ? null : millis;
    }
    return null;
  }

  function statusSucceeded(view, status) {
    var state = cwQueryService.ingestionStatus;
    state.failures = 0;
    state.error = null;
    state.forbidden = false;
    // the figures on screen are the last full answer's, so only a full answer dates them
    if (view.filter) {
      return;
    }
    state.stale = status.stale;
    state.asOf = status.asOf !== null ? status.asOf : Date.now();
    // only an unfiltered answer can say there is nothing at all; under MB-75575 that is also what a
    // user who may see no link gets, so it is a state of its own and not a failure
    state.empty = status.links.length === 0;
  }

  function statusFailed(error) {
    var state = cwQueryService.ingestionStatus;
    state.failures++;
    state.forbidden = error.status === 403;
    // what is on screen is now older than the poll that just failed; asOf still dates it
    state.stale = true;
    if (state.forbidden) {
      state.error = "No permission to view ingestion status";
    } else if (state.failures >= FAILURES_BEFORE_ERROR) {
      state.error = "Ingestion status unavailable (" +
        (error.status > 0 ? "HTTP " + error.status : "no response") + ")" +
        (error.message ? ": " + error.message : "") + ", retrying";
    }
  }

  function furthestBehindCount() {
    var n = cwQueryService.options.furthest_behind;
    return (typeof n === "number" && n > 0) ? n : 0;
  }

  // re-ranked from the snapshot on screen, so the list never runs ahead of the links beside it
  function setFurthestBehind(n) {
    cwQueryService.options.furthest_behind = n;
    saveStateToStorage();
    if (lastFullStats) {
      updateFurthestBehind(lastFullStats);
    } else {
      cwQueryService.furthestBehind = null;
      if (n > 0) {
        getAnalyticsShadowingStats(true);
      }
    }
  }

  function chooseStatusView(force) {
    if (force || Date.now() - lastFullStatus >= FULL_STATUS_INTERVAL) {
      return {kind: "full", params: {sparse: "true"}};
    }
    return openedCollectionsView();
  }

  // the status parameters, each with the catalogue field it matches (the workbench's keyspace
  // query names a collection in id; its collectionName is the source collection)
  var statusFilters = [
    ["database", "DatabaseName"], ["scope", "DataverseName"], ["collection", "id"], ["link", "LinkName"]];

  // the narrowest filter the server accepts that still covers every collection the user has opened;
  // its parameters combine with AND and take one value each, so it keeps only what they all share
  function openedCollectionsView() {
    var opened = cwQueryService.shadows.filter(function (shadow) {
      return shadow.expanded && !shadow.external && shadow.LinkName;
    });
    if (!opened.length) {
      return null;
    }
    var params = {};
    statusFilters.forEach(function (filter) {
      var value = opened[0][filter[1]];
      if (typeof value === "string" && value.length && opened.every(function (shadow) {
        return shadow[filter[1]] === value;
      })) {
        params[filter[0]] = value;
      }
    });
    return {kind: "opened", params: params, filter: params};
  }

  function inStatusView(view, shadow) {
    return !view.filter || statusFilters.every(function (filter) {
      return !view.filter.hasOwnProperty(filter[0]) || shadow[filter[1]] === view.filter[filter[0]];
    });
  }

  // a full answer replaces the whole snapshot at once; a filtered one only the rates of what it covers
  function applyStatusView(view, statsJson) {
    var collectionsStats = extractShadowingStats(statsJson);
    if (view.filter) {
      updateDatasetActivity(collectionsStats, function (shadow) {
        return inStatusView(view, shadow);
      });
      return;
    }
    updateDatasetShadowingProgress(collectionsStats, undefined, extractLinkDefaults(statsJson));
    updateLinkBuckets(statsJson);
    updateFurthestBehind(collectionsStats);
    lastFullStats = collectionsStats;
    lastFullStatus = Date.now();
  }

  // furthest behind first, as worst=N orders them: unknown lags last, ties by collection name
  function updateFurthestBehind(collectionsStats) {
    var n = furthestBehindCount();
    if (!n) {
      cwQueryService.furthestBehind = null;
      return;
    }
    var shadowsByName = _.keyBy(cwQueryService.shadows, "datasetFullyQualifiedName");
    // A service older than MB-75322 reports no freshness at all - a 3.1 node still runs the older
    // release's service until a rolling upgrade completes - so an empty list would claim that no
    // collection is behind when nothing was measured. Say so only when some lag is known.
    var keys = Object.keys(collectionsStats);
    // One that is not ingesting has no lag from any service, so it says nothing either way.
    var ingesting = keys.filter(function (key) { return !collectionsStats[key].notIngesting; });
    cwQueryService.freshnessKnown = !ingesting.length || ingesting.some(function (key) {
      return typeof collectionsStats[key].freshnessLag === "number";
    });
    cwQueryService.someNotIngesting = ingesting.length < keys.length;
    cwQueryService.furthestBehind = keys
      .filter(function (key) { return isBehind(collectionsStats[key].freshnessLag); })
      .map(function (key) {
        var stats = collectionsStats[key];
        var name = stats.scope + "." + stats.collection;
        // a server older than MB-75897 does not say which database; the catalogue does
        var shadow = stats.database ? null : shadowsByName[name];
        var database = stats.database || (shadow && shadow.DatabaseName);
        return {
          key: database ? database + "." + name : name,
          name: database ? database + "." + name : name,
          link: collectionsStats[key].link,
          freshnessLag: collectionsStats[key].freshnessLag,
          freshness: freshnessForHumans(collectionsStats[key].freshnessLag)
        };
      })
      .sort(function (a, b) {
        return b.freshnessLag - a.freshnessLag || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
      })
      .slice(0, n);
  }

  function getAnalyticsStats(params) {
    var statsRequest = {
      url: cwConstantsService.analyticsStatsURL,
      method: "GET",
      params: params || {},
      headers: {'Content-Type': 'application/json', 'ignore-401': 'true', 'Analytics-Priority': '-1'}
    };
    return ($http(statsRequest));
  }

  // the states the service calls stopped or unhealthy; a bucket that is starting, or suspended while
  // a collection is added say, is about to run again
  var BUCKET_DOWN_STATES = ["cancelling", "stopping", "stopped", "temporarily_failed", "recovering"];

  // A link is connected as a whole, but ingests from each of its buckets separately (MB-46635), so
  // one of them can be down, dropped from the source say, while the metadata calls the link active.
  function updateLinkBuckets(statsJson) {
    var linkBucketsDown = {};
    var links = (statsJson && Array.isArray(statsJson.links)) ? statsJson.links : [];
    links.forEach(function (link) {
      var buckets = Array.isArray(link.buckets) ? link.buckets : [];
      var down = buckets.filter(function (bucket) {
        return BUCKET_DOWN_STATES.indexOf(bucket.state) >= 0;
      });
      if (down.length) {
        linkBucketsDown[linkFreshnessKey(link.name, link.scope)] = {
          count: down.length,
          text: "not ingesting from " + down.map(function (bucket) {
            return bucket.name + " (" + bucket.state.replace(/_/g, " ") + ")";
          }).join(", ")
        };
      }
    });
    cwQueryService.linkBucketsDown = linkBucketsDown;
  }

  /**
   * @return the buckets a connected link is not ingesting from, or null if there are none. A link
   *   that is disconnected ingests from none of its buckets, which its icon already says.
   */
  function getLinkBucketsDown(link) {
    if (!link || link.IsActive !== true) {
      return null;
    }
    return cwQueryService.linkBucketsDown[linkFreshnessKey(link.LinkName, link.DVName)] || null;
  }

  function applyShadowingStats(statsJson) {
    updateLinkBuckets(statsJson);
    updateDatasetShadowingProgress(extractShadowingStats(statsJson), undefined,
        extractLinkDefaults(statsJson));
  }

  // A sparse answer (MB-76047) lists only the collections that are not caught up, and gives each
  // link a default, with a count, standing for the rest of its collections: one it leaves out is
  // caught up, not unknown. The answer says it is sparse by carrying the default, whatever was
  // asked, so a server that ignores the parameter is read as before. A link whose count is 0 stands
  // for no collection, so one it leaves out is still unknown. Keyed by link name; null when dense.
  function extractLinkDefaults(statsJson) {
    var defaults = null;
    var links = (statsJson && Array.isArray(statsJson.links)) ? statsJson.links : [];
    links.forEach(function (link) {
      var dflt = link && link["default"];
      if (!dflt || typeof dflt !== "object" || !(dflt.count > 0)) {
        return;
      }
      defaults = defaults || {};
      defaults[link.name] = {
        link: link.name,
        progress: round((typeof dflt.progress === "number" ? dflt.progress : 1) * 100, 1),
        timeLag: null,
        itemsRemaining: null,
        rate: (typeof dflt.mutationsPerSecond === "number" && dflt.mutationsPerSecond >= 0)
            ? dflt.mutationsPerSecond : 0,
        freshnessLag: (typeof dflt.freshnessLag === "number" && dflt.freshnessLag >= 0)
            ? dflt.freshnessLag : 0
      };
    });
    return defaults;
  }

  function extractShadowingStats(statsJson) {
    let collectionsStats = {};
    if ('links' in statsJson) {
      let links = statsJson['links'];
      for (let i = 0; i < links.length; i++) {
        let linkStates = links[i];
        if ('state' in linkStates) {
          parseLinkStates(linkStates, collectionsStats, links[i].name);
        }
      }
    }
    return collectionsStats;
  }


  function parseLinkStates(linkStates, collectionsStats, linkName) {
      let states = linkStates['state'];
      for (let i = 0; i < states.length; i++) {
        let state = states[i];
        parseState(state, collectionsStats, linkName);
      }
  }

  // Collections are keyed by database as well once the server reports it (MB-75897), since the same
  // scope name can exist in two databases; a server that does not report it is matched without.
  function statsKey(database, scope, collection) {
    return (database ? database + "\u0000" : "") + scope + "." + collection;
  }

  function shadowStats(collectionsStats, shadow) {
    var name = shadow.id;
    var key = statsKey(shadow.DatabaseName, shadow.DataverseName, name);
    if (collectionsStats.hasOwnProperty(key)) {
      return collectionsStats[key];
    }
    key = statsKey(null, shadow.DataverseName, name);
    return collectionsStats.hasOwnProperty(key) ? collectionsStats[key] : undefined;
  }

  function parseState(state, collectionsStats, linkName) {
    // a state entry with a status and no figures lists collections whose link is not ingesting
    // from their bucket (MB-75895): they exist, but are disconnected whatever the link says
    if ('scopes' in state && typeof state.progress !== "number" && state.status) {
      state['scopes'].forEach(function (scope) {
        scope.collections.forEach(function (c) {
          collectionsStats[statsKey(scope.database, scope.name, c.name)] = {
            link: linkName, database: scope.database, scope: scope.name, collection: c.name,
            notIngesting: true, freshnessLag: null
          };
        });
      });
      return;
    }
    if ('scopes' in state) {
      let scopes = state['scopes'];
      let progress = round(state.progress * 100, 1);
      let timeLag = timeForHumans(state.timeLag);
      // only reported while a collection backfills from seqno 0; otherwise there is no count to show (MB-75527)
      let itemsRemaining = (typeof state.itemsRemaining === "number" && state.itemsRemaining > 0)
          ? state.itemsRemaining : null;
      // per state entry, so every collection it lists takes the same rate, as with progress
      let rate = (typeof state.mutationsPerSecond === "number" && state.mutationsPerSecond >= 0)
          ? state.mutationsPerSecond : null;
      for (let i = 0; i < scopes.length; i++) {
        let scopeName = scopes[i].name;
        let collections = scopes[i].collections;
        for(let j = 0; j < collections.length; j++) {
          // freshnessLag is per collection, in milliseconds, and absent while unknown (MB-75322)
          let freshnessLag = collections[j].freshnessLag;
          collectionsStats[statsKey(scopes[i].database, scopeName, collections[j].name)] = {
            "link": linkName,
            "database": scopes[i].database,
            "scope": scopeName,
            "collection": collections[j].name,
            "progress": progress,
            "timeLag": timeLag,
            "itemsRemaining": itemsRemaining,
            "rate": rate,
            "freshnessLag": (typeof freshnessLag === "number" && freshnessLag >= 0) ? freshnessLag : null
          };
        }
      }
    }
  }

  function timeForHumans(millis) {
    if(!millis) {
      return null;
    }
    // whole seconds below, so anything shorter would read as nothing at all
    if (millis < 1000) {
      return "< 1s";
    }
    try {
      var seconds = millis / 1000;
      var levels = [
        [Math.floor(seconds / 31536000), 'years'],
        [Math.floor((seconds % 31536000) / 86400), 'd'],
        [Math.floor(((seconds % 31536000) % 86400) / 3600), 'h'],
        [Math.floor((((seconds % 31536000) % 86400) % 3600) / 60), 'm'],
        [Math.floor((((seconds % 31536000) % 86400) % 3600) % 60), 's'],
      ];
      var returntext = '';
      for (var i = 0, max = levels.length; i < max; i++) {
        if ( levels[i][0] === 0 ) continue;
        returntext += ' ' + levels[i][0] + levels[i][1];
      }
      return returntext.trim();
    } catch (e) {
      logWorkbenchError("failed to get human readable time from " + millis + " error " + e);
      return null;
    }
  }

  // up to date only when the gap is 0; any lag at all is behind, a sub-second one reading "< 1s"
  function isBehind(freshnessLag) {
    return typeof freshnessLag === "number" && freshnessLag > 0;
  }

  // how stale a collection's data is, as opposed to timeLag, which estimates how long a backlog will take to drain
  function freshnessForHumans(millis) {
    if (millis === null || millis === undefined) {
      return null;
    }
    if (!isBehind(millis)) {
      return "up to date";
    }
    return timeForHumans(millis) + " behind";
  }

  // a collection counts as taking updates after this many polls in a row that saw some, and as idle
  // after as many that saw none, so a rate hovering about 0 does not make its icon flicker
  var FLOW_POLLS = 2;

  // compact, as "53K" or "2.5M"; for counts and rates alike
  function numberForHumans(perSecond) {
    var units = [[1e9, "G"], [1e6, "M"], [1e3, "K"]];
    for (var i = 0; i < units.length; i++) {
      if (perSecond >= units[i][0]) {
        var n = perSecond / units[i][0];
        return (n >= 10 ? Math.round(n) : Math.round(n * 10) / 10) + units[i][1];
      }
    }
    return String(Math.round(perSecond));
  }

  // rate is null when the server did not report one, which changes nothing
  function updateIngestActivity(shadow, rate) {
    if (rate === null || rate === undefined) {
      return;
    }
    var streak = shadow.flowStreak || 0;
    streak = rate > 0 ? Math.min(Math.max(streak, 0) + 1, FLOW_POLLS)
                      : Math.max(Math.min(streak, 0) - 1, -FLOW_POLLS);
    shadow.flowStreak = streak;
    if (streak === FLOW_POLLS) {
      shadow.flowing = true;
    } else if (streak === -FLOW_POLLS || shadow.flowing === undefined) {
      shadow.flowing = false;
    }
    shadow.flowRate = numberForHumans(rate) + " items/sec";
    // the status line follows the icon, so the two never disagree while it settles
    shadow.flowStatus = shadow.flowing ? shadow.flowRate : "idle";
  }

  function stopIngestActivity(shadow) {
    shadow.flowing = false;
    shadow.flowStreak = 0;
    shadow.flowRate = null;
    // the warning already says it is not ingesting
    shadow.flowStatus = null;
  }

  // A collection's status, shown on its own line in the tree after its name, as one string so the row
  // binds a single value: whatever is under way, its lag, then its rate. A collection that is up to
  // date and not taking updates has nothing worth a word, so shows only its name.
  function updateStatusText(shadow) {
    var parts = [];
    if (shadow.LinkName && !shadow.external && shadow.remaining === cwQueryService.datasetDisconnectedState) {
      shadow.statusText = "not ingesting";
      return;
    }
    if (shadow.progress >= 0 && shadow.remaining > 0) {
      parts.push("progress " + shadow.progress + "%");
    }
    if (shadow.itemsRemaining > 0) {
      parts.push(numberForHumans(shadow.itemsRemaining) + " item" + (shadow.itemsRemaining > 1 ? "s" : "") +
          " remaining");
    }
    if (shadow.timeLag) {
      parts.push(shadow.timeLag + " est. time remaining");
    }
    var settled = !parts.length && shadow.freshness === "up to date" && !shadow.flowing;
    if (shadow.freshness) {
      parts.push(shadow.freshness);
    }
    if (shadow.flowStatus) {
      parts.push(shadow.flowStatus);
    }
    shadow.statusText = settled ? null : (parts.join(" | ") || null);
  }

  function linkFreshnessKey(linkName, dataverseName) {
    return dataverseName === undefined ? String(linkName) : String(dataverseName) + "\u0000" + String(linkName);
  }

  function addToLinkFreshness(linkFreshness, key, freshnessLag) {
    let summary = linkFreshness[key];
    if (!summary) {
      summary = linkFreshness[key] = {worstLag: 0, behind: 0, known: 0, notIngesting: 0};
    }
    summary.known++;
    summary.worstLag = Math.max(summary.worstLag, freshnessLag);
    if (isBehind(freshnessLag)) {
      summary.behind++;
    }
    summary.worst = freshnessForHumans(summary.worstLag);
    updateLinkFreshnessText(summary);
  }

  // the roll-up's one line, bound as a single value; a collection that is not ingesting has no lag to
  // count, but it is not up to date either
  function updateLinkFreshnessText(summary) {
    var parts = [];
    if (summary.behind > 0) {
      parts.push("worst " + summary.worst, summary.behind + " of " + summary.known + " collections behind");
    }
    if (summary.notIngesting > 0) {
      parts.push(summary.notIngesting + " of " + (summary.known + summary.notIngesting) +
          " collections not ingesting");
    }
    summary.text = parts.length ? parts.join(" | ") : "collections up to date";
  }

  function addNotIngesting(linkFreshness, key) {
    let summary = linkFreshness[key];
    // with no lag known on the link there is no roll-up to correct
    if (summary) {
      summary.notIngesting++;
      updateLinkFreshnessText(summary);
    }
  }

  /**
   * @return the worst freshness lag of a link's collections and how many are behind, counted as the
   *   cbas_link_dcp_freshness_* metrics count them; or null while no collection's lag is known. With a
   *   dataverse, only that dataverse's collections count, for the views that list a link per dataverse.
   */
  function getLinkFreshness(link, dataverse) {
    if (!link) {
      return null;
    }
    let key = linkFreshnessKey(link.LinkName, dataverse ? dataverse.DataverseName : undefined);
    return cwQueryService.linkFreshness[key] || null;
  }

  // covers says which collections the response speaks for; one it covers but does not list is not
  // ingesting, while one outside it keeps what an earlier response said. With linkDefaults, from a
  // sparse answer, one its link's default stands for is caught up instead.
  function updateDatasetShadowingProgress(shadowingStats, covers, linkDefaults) {
    for (var i = 0; i < cwQueryService.shadows.length; i++) {
      var shadow = cwQueryService.shadows[i];
      if (!shadow.external && (!covers || covers(shadow))) {
        var collectionStats = shadowStats(shadowingStats, shadow);
        if (collectionStats == null && linkDefaults && linkDefaults.hasOwnProperty(shadow.LinkName)) {
          collectionStats = linkDefaults[shadow.LinkName];
        }
        // absent from a full answer, a collection's ingestion is not known yet, newly created say,
        // unless its link is down, which the warning shows
        shadow.statusKnown = collectionStats != null;
        if (collectionStats != null && !collectionStats.notIngesting) {
          shadow.progress = collectionStats.progress;
          shadow.timeLag = collectionStats.timeLag;
          shadow.freshnessLag = collectionStats.freshnessLag;
          shadow.freshness = freshnessForHumans(collectionStats.freshnessLag);
          shadow.itemsRemaining = collectionStats.itemsRemaining;
          updateIngestActivity(shadow, collectionStats.rate);
          shadow.remaining = shadow.progress === 100 ? 0 : 1;
          if (shadow.link)
            shadow.link.remaining = shadow.remaining;
          updateStatusText(shadow);
          continue;
        }
        // the server stops reporting a lag while the link is down, so neither is shown
        shadow.freshnessLag = null;
        shadow.freshness = null;
        shadow.itemsRemaining = null;
        shadow.remaining = cwQueryService.datasetDisconnectedState;
        stopIngestActivity(shadow);
        var globalLinks = collectionStats ? null : cwQueryService.global_links;
        if (globalLinks) {
          for (var j = 0; j < globalLinks.length; j++) {
            var link = globalLinks[j];
            if (link.LinkName === shadow.LinkName) {
              // Found the link, use its active state
              shadow.remaining = (link.IsActive === true) ? 0 : cwQueryService.datasetDisconnectedState;
              break;
            }
          }
        }
        if (shadow.link) {
          shadow.link.remaining = shadow.remaining;
          shadow.link.progress = 0;
          shadow.link.seqnoLag = 0;
          shadow.link.itemsQueued = 0;
          shadow.link.mutationsPerSecond = 0;
        }
        updateStatusText(shadow);
      }
    }
    updateLinkFreshness();
  }

  // Between full answers, only whether a collection is taking updates moves: its status, lag and
  // progress stay as the snapshot has them, so nothing else on screen goes out of step with them.
  // One the filter covers but the answer leaves out has stopped, and the next full answer says why.
  function updateDatasetActivity(shadowingStats, covers) {
    for (var i = 0; i < cwQueryService.shadows.length; i++) {
      var shadow = cwQueryService.shadows[i];
      if (shadow.external || !covers(shadow) || shadow.remaining === cwQueryService.datasetDisconnectedState) {
        continue;
      }
      var collectionStats = shadowStats(shadowingStats, shadow);
      if (collectionStats != null && !collectionStats.notIngesting) {
        updateIngestActivity(shadow, collectionStats.rate);
      } else {
        stopIngestActivity(shadow);
      }
      updateStatusText(shadow);
    }
  }

  // over every collection of the snapshot
  function updateLinkFreshness() {
    let linkFreshness = {};
    for (var i = 0; i < cwQueryService.shadows.length; i++) {
      var shadow = cwQueryService.shadows[i];
      if (!shadow.external && typeof shadow.freshnessLag === "number") {
        addToLinkFreshness(linkFreshness, linkFreshnessKey(shadow.LinkName), shadow.freshnessLag);
        addToLinkFreshness(linkFreshness, linkFreshnessKey(shadow.LinkName, shadow.DataverseName),
            shadow.freshnessLag);
      }
    }
    // only those the service says are not ingesting; one it leaves out is not known to be
    cwQueryService.shadows.forEach(function (shadow) {
      if (!shadow.external && shadow.statusKnown &&
          shadow.remaining === cwQueryService.datasetDisconnectedState) {
        addNotIngesting(linkFreshness, linkFreshnessKey(shadow.LinkName));
        addNotIngesting(linkFreshness, linkFreshnessKey(shadow.LinkName, shadow.DataverseName));
      }
    });
    cwQueryService.linkFreshness = linkFreshness;
  }

  function round(value, precision) {
    var multiplier = Math.pow(10, precision || 0);
    return Math.round(value * multiplier) / multiplier;
  }

  //
  // this method uses promises and recursion to get the schemas for a list of
  // buckets in sequential order, waiting for each one before moving on to the next.
  // the first thing we do is get the count of documents in the bucket. This might
  // return an authentication error, meaning that the bucket is locked to us. Once
  // we have the count information, and validate access, we get the schema for the bucket
  //

  function getInfoForBucketBackground(bucketList, currentIndex) {
    // if we've run out of buckets, nothing more to do
    if (currentIndex < 0 || currentIndex >= bucketList.length)
      return;

    //console.log("Getting info for: " + bucketList[currentIndex].id);

    testAuth(bucketList[currentIndex],
      function () { // authentication succeeded, get the schema for the bucket
        var res = getSchemaForBucket(bucketList[currentIndex]);
        if (res && res.then)
          res.then(function successCallback(response) {
            getInfoForBucketBackground(bucketList, currentIndex + 1);
          }, function errorCallback(response) {
            getInfoForBucketBackground(bucketList, currentIndex + 1);
          });
      },
      function () { // authentication failed, just move on to the next bucket
        getInfoForBucketBackground(bucketList, currentIndex + 1);
      });
  }


  //
  // test authentication for a bucket by asking for the document count, if no permissions error 10000 comes back
  //

  function testAuth(bucket, success, failure) {
    // start by getting the document count for each bucket
    let queryText = "select count(*) cnt from `" + bucket.id + '`';

    let res1 = executeQueryUtil(queryText, null, null, false, false)
      .then(function successCallback(resp) {
          var data = resp.data, status = resp.status;

          // data might have a result array with an object {cnt: <count> }
          if (data && _.isArray(data.results) && data.results.length > 0 && _.isNumber(data.results[0].cnt)) {
            bucket.count = data.results[0].cnt;
            success();
          }

          // data might have authorization error
          else if (data.errors && _.isArray(data.errors) && data.errors.length > 0 && data.errors[0].code == 10000) {
            bucket.passwordNeeded = true;
            failure();
          }
        },

        // error status from query about indexes
        function errorCallback(resp) {
          var data = resp.data, status = resp.status;
          // auth errors come back here
          if (data && data.errors && _.isArray(data.errors) && data.errors.length > 0 && data.errors[0].code == 10000) {
            bucket.passwordNeeded = true;
            failure();
          }
        });
  }

  //
  // Get a schema for a given, named bucket.
  //

  function getSchemaForBucket(bucket) {

    // schema inferencing only in enterprise

    if (!mnPools.export.isEnterprise) {
      bucket.schema_error = "Enterprise Edition needed for Schema inferencing.";
      return;
    }

    //console.log("Getting schema for : " + bucket.id);

    //return $http(inferQueryRequest)
    return executeQueryUtil("infer `" + bucket.id + "`;", schemaInferSource, null, false, false)
        .then(function successCallback(response) {
        //console.log("Done with schema for: " + bucket.id);
        //console.log("Schema status: " + status);
        //console.log("Schema data: " + JSON.stringify(response.data));

        bucket.schema.length = 0;

        if (!response || !response.data)
          bucket.schema_error = "Empty or invalid server response: ";
        else if (response.data.errors) {
          bucket.schema_error = "Unable to get schema: " + JSON.stringify(response.data.errors);
        } else if (response.data.status == "stopped") {
          bucket.schema_error = "Unable to get schema, query stopped on server.";
        } else if (response.data.status != "success") {
          bucket.schema_error = "Unable to get schema: " + response.data.status;
        } else if (_.isString(response.data.results))
          bucket.schema_error = response.data.results;
        else {
          //console.log("Got schema: " + JSON.stringify(response.data.results));
          bucket.schema = response.data.results[0];

          var totalDocCount = 0;
          for (var i = 0; i < bucket.schema.length; i++)
            totalDocCount += bucket.schema[i]['#docs'];

          getFieldNamesFromSchema(bucket.schema, "");
          getFieldNamesFromSchema(bucket.schema, bucket.name);
          refreshAutoCompleteArray();

          //console.log("for bucket: " + bucket.name + " got doc count: " + totalDocCount)
          bucket.totalDocCount = totalDocCount;

          for (var i = 0; i < bucket.schema.length; i++)
            bucket.schema[i]['%docs'] = (bucket.schema[i]['#docs'] / totalDocCount * 100);

          // we have an array of columns that are indexed. Let's mark the individual
          // fields, now that we have a schema.
          bucket.indexed_fields = {};

          // each element of the sec_ind array is an array of field names, turn into a map
          _.forEach(bucket.sec_ind, function (elem) {
            _.forEach(elem, function (field) {
              // for now we can't handle objects inside arrays, so we'll just flag the
              // array field as having an index. Also, we need to remove any parens.
              var bracket = field.indexOf('[');
              if (bracket >= 0)
                field = field.substring(0, bracket);

              field = field.replace(/\(/g, '').replace(/\)/g, '');

              //console.log("Index on: " + field);
              bucket.indexed_fields[field] = true;
            })
          });

          for (var flavor = 0; flavor < bucket.schema.length; flavor++) { // iterate over flavors
            markIndexedFields(bucket.indexed_fields, bucket.schema[flavor], "");
            bucket.schema[flavor].hasFields = Object.keys(bucket.schema[flavor].properties).length > 0;
          }

          if (bucket.schema.length)
            bucket.schema.unshift({
              Summary: "Summary: " + bucket.schema.length + " flavors found, sample size " + totalDocCount + " documents",
              hasFields: true
            });
        }

      }, function errorCallback(response) {
        var error = "Error getting schema for bucket: " + bucket.id;
        if (response)
          if (response.data && response.data.errors) {
            error += ", " + JSON.stringify(response.data.errors, null, '  ');
            bucket.schema_error = response.data.errors;
          } else if (response.status)
            error += ", " + response.status;
          else
            error += JSON.stringify(response);

        console.log("   error: " + error);
      });

  };

  //
  // When we get the schema, we need to mark the indexed fields. We start at the top
  // level, but recursively traverse any subtypes, keeping track of the path that we
  // followed to get to the subtype.
  //

  function markIndexedFields(fieldMap, schema, path) {
    //console.log("marking schema size: "+schema.fields.length + " with path: " + path);

    _.forEach(schema['properties'], function (theField, field_name) {
      // in the list of indexed fields, the field names are quoted with back quotes
      var quoted_field_name = '`' + field_name + '`';
      if (path.length > 0)
        quoted_field_name = path + quoted_field_name;

      //console.log(" checking field: " + quoted_field_name);

      // are we in the index map?
      if (fieldMap[quoted_field_name]) {
        theField.indexed = true;
      }

      // do we have a subtype to traverse?
      if (theField.properties)
        markIndexedFields(fieldMap, theField, path + '`' + field_name + '`.');
    });
  };


  //
  // javascript can't handle long ints - any number more than 53 bits cannot be represented
  // with perfect precision. yet the JSON format allows for long ints. To avoid rounding errors,
  // we will search returning data for non-quoted long ints, and if they are found,
  // 1) put the raw bytes of the result into a special field, so that the JSON editor can
  //    show long ints as they came from the server
  // 2) convert all long ints into quoted strings, so they appear properly in the table and tree
  //    views
  //

  function fixLongInts(rawBytes) {
    try {
      if (!rawBytes)
        return rawBytes;

      var matchNonQuotedLongInts = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[:\s\[,](\-?[0-9]{16,})[,\s\]}]|[:\s\[,](\-?[0-9\.]{17,})[,\s\]}]/ig;
      var longIntCount = 0;
      var matchArray = matchNonQuotedLongInts.exec(rawBytes);
      while (matchArray != null) {
        if (matchArray[1]) // group 1, a non-quoted long int
          longIntCount++;
        matchArray = matchNonQuotedLongInts.exec(rawBytes);
      }

      //console.log("Got response, longIntcount: " + longIntCount + ", raw bytes: " + rawBytes);

      // if no long ints, just return the original bytes parsed

      if (longIntCount == 0) try {
        return (JSON.parse(rawBytes));
      } catch (e) {
        return (rawBytes);
      }

      // otherwise copy the raw bytes, replace all long ints in the copy, and add the raw bytes as a new field on the result
      else {
        matchNonQuotedLongInts.lastIndex = 0;
        matchArray = matchNonQuotedLongInts.exec(rawBytes);
        //console.log("Old raw: " + rawBytes);
        var result = JSON.parse(rawBytes);
        var newBytes = "";
        var curBytes = rawBytes;

        while (matchArray != null) {
          if (matchArray[1]) { // group 1, a non-quoted long int
            //console.log("  Got longInt: " + matchArray[1] + " with lastMatch: " + matchNonQuotedLongInts.lastIndex);
            //console.log("  remainder: " + rawBytes.substring(matchNonQuotedLongInts.lastIndex));
            var matchLen = matchArray[1].length;
            newBytes += curBytes.substring(0, matchNonQuotedLongInts.lastIndex - matchLen - 1) + '"' +
            matchArray[1] + '"';
            curBytes = curBytes.substring(matchNonQuotedLongInts.lastIndex - 1);
            matchNonQuotedLongInts.lastIndex = 0;
          }
          matchArray = matchNonQuotedLongInts.exec(curBytes);
        }
        newBytes += curBytes;
        //console.log("New raw: " + newBytes);
        result = JSON.parse(newBytes);

        // see if we can pull just the result out of the rawBytes
        var rawResult = findResult(rawBytes);

        if (rawResult)
          result.rawJSON = '\t' + rawResult;
        else
          result.rawJSON = rawBytes;

        return result;
      }
    } catch (error) {
      // do not return the response data as it might be incorrect
      return '{"status": "Result is returned but cannot be displayed"}';
    }
  }

  //
  // getRawResultsFromBytes
  //
  // there's a lot of stuff coming back with query results, but we want only the
  // results themselves. With long numbers, we have to pull those results out of
  // the raw bytes without parsing them.
  //

  function findResult(buffer) {
    // the stuff coming back from the server is a JSON object: "{" followed by
    // quoted field names, ":", and a JSON value (which is recursive). Since we want
    // to find the results without parsing, find the "results: " key, then figure
    // out where it ends.

    var curLoc = 0;
    var whitespace = /\s/;
    var len = buffer.length;

    while (curLoc < len && whitespace.test(buffer.charAt(curLoc))) curLoc++; // ignore whitespace

    if (curLoc >= len && buffer.charAt(curLoc) != '{')
      return null; // expect object start
    else
      curLoc++;

    // loop through each field/value until we see a close brace

    while (curLoc < len) {
      // past the opening of the object, now look for quoted field names followed by ":"
      while (curLoc < len && whitespace.test(buffer.charAt(curLoc))) curLoc++; // ignore whitespace

      if (curLoc >= len || buffer.charAt(curLoc) != '"') // expect open quote
        return null; // expect field name start, otherwise we are done
      else
        curLoc++;

      var fieldStart = curLoc++;
      curLoc = moveToEndOfString(buffer, curLoc);
      if (curLoc >= len) return (null); //make sure we didn't go off the end

      var fieldName = buffer.substring(fieldStart, curLoc);
      //console.log("Got field: " + fieldName);

      var valueStart = curLoc + 3;
      curLoc = moveToEndOfValue(buffer, curLoc + 1); // start after close quote

      //console.log("raw: " + buffer.substring(fieldStart-1,curLoc-1));

      if (curLoc < len && fieldName == "results")
        return (buffer.substring(valueStart, curLoc - 1));
    }
  }

  //
  // utility function to traverse strings, finding the end
  //

  function moveToEndOfString(buffer, curLoc) {
    while (curLoc < buffer.length) {     // loop until close quote
      var cur = buffer.charAt(curLoc);
      if (cur == '\\')
        curLoc += 2; // skip quoted characters
      else if (cur != '"')
        curLoc++;
      else
        break;
    }
    return curLoc;
  }

  // utility function to find the end of a value, which might be an number, string,
  // object, or array, whose value ends with a comma or a close brace (marking
  // the end of everything)

  function moveToEndOfValue(buffer, curLoc) {
    // now parse the value, which might be an number, string, object, or array,
    // whose value ends with a comma or a close brace (marking the end of everything)

    var braceCount = 0;
    var bracketCount = 0;

    while (curLoc < buffer.length) {
      //console.log(curLoc + ": " + buffer.charAt(curLoc) + ", braces: " + braceCount + ", brackets: " + bracketCount);
      switch (buffer.charAt(curLoc++)) {
        case '{':
          braceCount++;
          break;
        case '}': // if we're not inside an array or object, we're done
          if (braceCount == 0 && bracketCount == 0)
            return (curLoc);
          else
            braceCount--;
          break;
        case '[':
          bracketCount++;
          break;
        case ']':
          bracketCount--;
          break;
        case '"':
          curLoc = moveToEndOfString(buffer, curLoc) + 1;
          break;
        case ',':
          if (braceCount == 0 && bracketCount == 0)
            return (curLoc);
          break;
        default: // ignore other characters
      }
    }
    return (curLoc);
  }

  //
  // manage query monitoring for analytics
  //

  function updateQueryMonitoring(category) {

    var url = '';

    switch (category) {
      case 1:
        url = cwConstantsService.activeRequestsURL;
        break;
      case 2:
        url = cwConstantsService.completedRequestsURL;
        break;
      case 3:
        url = cwConstantsService.openRequestsURL;
        break;
      default:
        return;
    }

    var queriesRequest = {
      url: url,
      method: "GET",
      headers: {'Content-Type': 'application/json', 'ignore-401': 'true', 'Analytics-Priority': '-1'}
    };

    var result = [];

    return $http(queriesRequest)
      .then(function success(response) {
          var data = response.data;
          var status = response.status;
          var headers = response.headers;
          var config = response.config;

          // The REST API should return the same structure as the SQL query
          result = data;

          // we need to reformat the duration values coming back
          // since they are numbers, convert to time

          for (var i = 0; i < result.length; i++) if (result[i].elapsedTime) {
            result[i].elapsedTime = qwQueryPlanService.convertTimeFloatToFormattedString(result[i].elapsedTime);
          }

          switch (category) {
            case 1:
              cwQueryService.monitoring.active_requests = result;
              cwQueryService.monitoring.active_updated = new Date();
              break;
            case 2:
              cwQueryService.monitoring.completed_requests = result;
              cwQueryService.monitoring.completed_updated = new Date();
              break;
            case 3:
              cwQueryService.monitoring.open_requests = result;
              cwQueryService.monitoring.open_updated = new Date();
              break;
          }


        },
        function error(response) {
          var data = response.data;
          var status = response.status;
          var headers = response.headers;
          var config = response.config;

          //console.log("Mon Error Data: " + JSON.stringify(data));
          //console.log("Mon Error Status: " + JSON.stringify(status));
          //console.log("Mon Error Headers: " + JSON.stringify(headers));
          //console.log("Mon Error Config: " + JSON.stringify(config));
          var error = "Error with query monitoring";

          if (data && data.errors)
            error = error + ": " + JSON.stringify(data.errors);
          else if (status && _.isString(data))
            error = error + ", returned status: " + status + ", " + data;
          else if (status)
            error = error + ", returned status: " + status;

          logWorkbenchError(error);
          //        console.log("Got error: " + error);

          switch (category) {
            case 1:
              cwQueryService.monitoring.active_requests = [{statment: error}];
              cwQueryService.monitoring.active_updated = new Date();
              break;
            case 2:
              cwQueryService.monitoring.completed_requests = [{statement: error}];
              cwQueryService.monitoring.completed_updated = new Date();
              break;
            case 3:
              cwQueryService.monitoring.open_requests = [{statement: error}];
              cwQueryService.monitoring.open_updated = new Date();
              break;
          }

        });
  };


  //
  // show an error dialog
  //

  function showErrorDialog(message) {
    qwDialogService.showErrorDialog("Error",message,null,true)
      .then(() => Promise.resolve("done"),() => Promise.resolve("done"));
  }

  function showWarningDialog(message) {
    qwDialogService.showErrorDialog("Warning",message,null,true)
      .then(() => Promise.resolve("done"),() => Promise.resolve("done"));
  }

  function showConfirmationDialog(title,message,details) {
    return(qwDialogService.showNoticeDialog("Warning",message,details));
  }

  //
  // functions for creating, changing, and removing remote links
  //

  function getCachedLinkInfo(dataverse, linkName) {
    if (_.isArray(cwQueryService.links))
      return cwQueryService.links.find(element => element.name == linkName && element.scope == dataverse);

    return (null);
  }

  function editLink(linkDialogScope) {
    return $http({
      url: "/_p/cbas/api/v1/link/" + encodeURIComponent(linkDialogScope.link_name),
      method: "PUT",
      data: convertDialogScopeToAPIdata(linkDialogScope),
    });
  }

  function createLink(linkDialogScope, dataverse) {
    var url = "/_p/cbas/api/v1/link/" + encodeURIComponent(linkDialogScope.link_name);
    var request = {
      url: url,
      method: "POST",
      data: convertDialogScopeToAPIdata(linkDialogScope),
    };
    return $http(request);
  }

  // Asks the server to try the link as the dialog has it, without saving it. The request is the one Save would
  // send, so what is tested is what would be saved.
  function testLink(linkDialogScope, test) {
    var data = convertDialogScopeToAPIdata(linkDialogScope);
    data.validateOnly = true;
    if (test && test.list) {
      // asks what the link's credentials can see: the targets, or the paths under the one named
      data.testList = true;
      if (test.target)
        data.testTarget = test.target;
    } else if (test && test.target) {
      data.testTarget = test.target;
      if (test.path)
        data.testPath = test.path;
      if (test.write)
        data.testWrite = true;
    }
    return $http({
      url: "/_p/cbas/api/v1/link/" + encodeURIComponent(linkDialogScope.link_name),
      method: linkDialogScope.is_new ? "POST" : "PUT",
      data: data,
    });
  }

  function fetchIcebergNamespaces(catalogName) {
    if (!catalogName) {
      return $q.reject(new Error("catalogName is required"));
    }
    return $http.get("/_p/cbas/api/v1/iceberg/catalog/" + encodeURIComponent(catalogName) + "/namespace");
  }

  function fetchIcebergTables(catalogName, namespace) {
    if (!catalogName || !namespace) {
      return $q.reject(new Error("catalogName and namespace are required"));
    }
    return $http.get("/_p/cbas/api/v1/iceberg/catalog/" + encodeURIComponent(catalogName) + "/namespace/" + encodeURIComponent(namespace) + "/table");
  }

  function createCatalog(catalogOptions) {
    var params = convertCatalogDialogToQueryParams(catalogOptions);
    return cwQueryService.executeQueryUtil(params, "ui_catalogs", false, false);
  }

  function convertCatalogDialogToQueryParams(options) {
    var withOptions = [];
    
    // Add predefined catalog parameters
    for (var key in options.catalog_params) {
      var value = options.catalog_params[key];
      // the region dropdown carries "Other" as an escape hatch; the real value is typed alongside it
      if (key === "sigv4SigningRegion" && value === "Other") {
        value = options.other_sigv4_region;
      }
      if (value) {
        withOptions.push(`"${key}": "${value}"`);
      }
    }
    
    // Add additional user-defined parameters
    if (options.additionalParams && options.additionalParams.length > 0) {
      options.additionalParams.forEach(function(param) {
        if (param.name && param.value) {
          withOptions.push(`"${param.name}": "${param.value}"`);
        }
      });
    }

    // only emitted when on: the server treats an absent property as "not vending", and rejects the
    // property outright on a source that cannot vend
    if (options.vendedCredentials) {
      withOptions.push('"vendedCredentials": "true"');
    }

    var sql = 'CREATE CATALOG `' + options.catalog_name + '` ' +
              'TYPE Iceberg ' +
              'SOURCE ' + options.catalog_source + ' ' +
              'AT `' + options.catalog_link + '`';
    
    if (withOptions.length > 0) {
      sql += ' WITH { ' + withOptions.join(', ') + ' }';
    } else {
      sql += ' WITH {}';
    }
    
    return sql;
  }

  function getAwsSupportedRegions() {
    $http({
      url: cwConstantsService.awsRegionsURL,
      headers: {'Content-Type': 'application/json', 'ignore-401': 'true', 'Analytics-Priority': '-1'},
      method: "GET"
    }).then(function success(resp) {
      cwQueryService.awsRegions = resp.data;
    }, function error(resp) {
      cwQueryService.awsRegions = [
        "af-south-1",
        "ap-east-1",
        "ap-northeast-1",
        "ap-northeast-2",
        "ap-northeast-3",
        "ap-south-1",
        "ap-southeast-1",
        "ap-southeast-2",
        "ca-central-1",
        "cn-north-1",
        "cn-northwest-1",
        "eu-central-1",
        "eu-north-1",
        "eu-south-1",
        "eu-west-1",
        "eu-west-2",
        "eu-west-3",
        "me-south-1",
        "sa-east-1",
        "us-east-1",
        "us-east-2",
        "us-west-1",
        "us-west-2",
      ];
    });;
  }

  function setKafkaLinkApiParams(options) {
    var params = {
      type: 'kafka'
    };

    var kafkaClusterDetails = {
      vendor: options.kafka_link.vendor,
      brokersUrl: options.kafka_link.bootstrap_servers,
      authenticationDetails: {
        authenticationType: options.kafka_link.confluent_auth,
        encryptionType: options.kafka_link.confluent_tls_enable ? "TLS" : "PLAINTEXT",
        credentials: {
          apiKey: options.kafka_link.username,
          apiSecret: options.kafka_link.password
        }
      }
    };
    // Add certificate if provided
    if (options.kafka_link.kafka_certificate) {
      kafkaClusterDetails.authenticationDetails.kafkaClusterCertificate = options.kafka_link.kafka_certificate;
    }
     kafkaClusterDetails.authenticationDetails.verifyHostname = options.kafka_link.verify_hostname;
    params.kafkaClusterDetails = JSON.stringify(kafkaClusterDetails);

    if (options.kafka_link.schema_registry_enable) {
      var schemaRegistryDetails = {
        connectionFields: {
          schemaRegistryURL: options.kafka_link.schema_registry_url,
          schemaRegistryCredentials: options.kafka_link.schema_registry_api_key + ":" + options.kafka_link.schema_registry_api_secret
        }
      };
      params.schemaRegistryDetails = JSON.stringify(schemaRegistryDetails);
    }
    return params;
  }

  // The certificates in a run of PEM text, one per element. Anything between them is dropped.
  function splitCertificates(text) {
    return (text || "").match(new RegExp(PEM_CERTIFICATE, "g")) || [];
  }

  function convertDialogScopeToAPIdata(scope) {
    var formData = {
      type: scope.link_type
    };

    if (scope.link_type == "couchbase") {
      formData.hostname = scope.couchbase_link.hostname;
      formData.preventRedirects = scope.couchbase_link.prevent_redirects;

      // none, half and full encryption types
      if (['none', 'half', 'full_password'].includes(scope.couchbase_link.encryption_type)) {
        formData.username = scope.couchbase_link.username;
        formData.password = scope.couchbase_link.password;
        formData.encryption = scope.couchbase_link.encryption_type;

        /*
          Since "certificates" is an array, any modification done on it is persisted and copied-by-reference everywhere.
          This could lead to side effects like editing a link, then closing the dialog or failing the operation
          (no successful edit), but still persisting the effect.

          Example:
          1- link1: certificates = ["cert1", "cert2", "cert3"]
          2- open edit link1 dialog, delete "cert1", close the dialog, without saving (or save but fail the operation)
          3- open the dialog again, the link will show ["cert2", "cert3"], the effect of deleting "cert1" got persisted
          in the cache even though the edit operation is not completed because arrays are copied-by-reference.

          To avoid this, the operations will all work on a copy (by value) of "certificates".
        */
        if (scope.couchbase_link.encryption_type == 'full_password') {
          formData.encryption = 'full';
          formData.certificates = JSON.stringify(scope.couchbase_link.certificates);
        }
      }

      // client certificate and encrypted client certificate encryption types
      if (['full_client_certificate', 'full_encrypted_client_certificate'].includes(scope.couchbase_link.encryption_type)) {
        formData.certificates = JSON.stringify(scope.couchbase_link.certificates);
        formData.clientCertificate = scope.couchbase_link.client_certificate;
        formData.clientKey = scope.couchbase_link.client_key;
        formData.encryption = 'full';

        if (scope.couchbase_link.encryption_type == 'full_encrypted_client_certificate') {
          formData.clientKeyPassphrase = {};
          formData.clientKeyPassphrase.type = scope.couchbase_link.client_key_passphrase.type;

          // plain private key passphrase type
          if (formData.clientKeyPassphrase.type == 'plain') {
            formData.clientKeyPassphrase.password = scope.couchbase_link.client_key_passphrase.password;
          }

          // rest private key passphrase type
          if (formData.clientKeyPassphrase.type == 'rest') {
            formData.clientKeyPassphrase.httpsOpts = {};
            formData.clientKeyPassphrase.url = scope.couchbase_link.client_key_passphrase.url;
            formData.clientKeyPassphrase.timeout = scope.couchbase_link.client_key_passphrase.timeout;
            formData.clientKeyPassphrase.httpsOpts.verifyPeer = scope.couchbase_link.client_key_passphrase.https_opts.verify_peer;
            var filtered = scope.couchbase_link.client_key_passphrase.http_headers.filter(function(value, index, arr){
              return value.name != null && value.name != '';
            });
            if (filtered.length > 0) {
              let headers = {};
              filtered.forEach(function (value, index, array) {
                headers[value.name] = value.value;
              });
              formData.clientKeyPassphrase.headers = headers;
            }
          }
          formData.clientKeyPassphrase = JSON.stringify(formData.clientKeyPassphrase);
        }
      }
    } else if (scope.link_type === "s3") {
      formData.region = scope.s3_link.region === "Other" ? scope.s3_link.other_region : scope.s3_link.region;
      formData.crossRegion = scope.s3_link.cross_region;
      formData.disableSslVerify = scope.s3_link.disable_ssl_verify;
      formData.pathStyleAddressing = scope.s3_link.path_style_addressing;

      if (scope.s3_link.override_checksum_behavior) {
        formData.checksumBehavior = scope.s3_link.checksum_behavior;
      } else {
        formData.checksumBehavior = "";
      }

      if (scope.s3_link.override_input_stream_type) {
        formData.inputStreamType = scope.s3_link.input_stream_type;
      } else {
        formData.inputStreamType = "";
      }

      if (scope.s3_link.override_change_detection_mode) {
        formData.changeDetectionMode = scope.s3_link.change_detection_mode;
      } else {
        formData.changeDetectionMode = "";
      }

      if (scope.s3_link.endpoint) {
          formData.serviceEndpoint = scope.s3_link.endpoint;
      }

      // The server takes an array with one certificate per element; it is empty where they do not apply:
      // endpoint is blank, http://, or SSL verification is disabled
      var endpointIsHttp = scope.s3_link.endpoint && scope.s3_link.endpoint.toLowerCase().startsWith('http://');
      if (!scope.s3_link.endpoint || endpointIsHttp || scope.s3_link.disable_ssl_verify) {
        formData.certificates = JSON.stringify([]);
      } else {
        formData.certificates = JSON.stringify(splitCertificates(scope.s3_link.certificates));
      }

      if (scope.s3_link.auth_type === "accesskeys") {
          if (scope.s3_link.access_key_id) {
            formData.accessKeyId = scope.s3_link.access_key_id;
          }
          if (scope.s3_link.secret_access_key) {
            formData.secretAccessKey = scope.s3_link.secret_access_key;
          }
          if (scope.s3_link.session_token) {
            formData.sessionToken = scope.s3_link.session_token;
          }
      }

      if (scope.s3_link.auth_type === "instanceprofile") {
        formData.instanceProfile = true;
      }

      if (scope.s3_link.auth_type === "crossaccounttrust") {
        formData.roleArn =  scope.s3_link.role_arn;
        if (scope.s3_link.external_id) {
          formData.externalId = scope.s3_link.external_id;
        }

        if (scope.s3_link.assumed_role_credentials === "instanceprofile") {
          formData.instanceProfile = true;
        } else if (scope.s3_link.assumed_role_credentials === "accesskeys") {
          formData.accessKeyId = scope.s3_link.access_key_id;
          formData.secretAccessKey = scope.s3_link.secret_access_key;
        }
      }
    } else if (scope.link_type === "azureblob" || scope.link_type === "azuredatalake") {
        formData.endpoint = scope.azure_link.endpoint;
        formData.disableSslVerify = scope.azure_link.disable_ssl_verify;

        if (scope.azure_link.auth_type === "sharedkey") {
            formData.accountName = scope.azure_link.account_name;
            formData.accountKey = scope.azure_link.account_key;
        }

        if (scope.azure_link.auth_type === "sharedaccesssignature") {
            formData.sharedAccessSignature = scope.azure_link.shared_access_signature;
        }

        if (scope.azure_link.auth_type === "managedidentity") {
            formData.managedIdentity = true;
            if (scope.azure_link.client_id) {
                formData.clientId = scope.azure_link.client_id;
            }
        }

        if (scope.azure_link.auth_type === "clientsecret") {
            formData.clientId = scope.azure_link.client_id;
            formData.tenantId = scope.azure_link.tenant_id;
            formData.clientSecret = scope.azure_link.client_secret;
        }
    } else if (scope.link_type === "gcs") {
        if (scope.gcs_link.auth_type === "applicationdefaultcredentials") {
          formData.applicationDefaultCredentials = true;
        }
        else if (scope.gcs_link.auth_type === "jsoncredentials") {
          formData.jsonCredentials = scope.gcs_link.json_credentials;
        }

      if (scope.gcs_link.endpoint) {
        formData.endpoint = scope.gcs_link.endpoint;
      }
      formData.disableSslVerify = scope.gcs_link.disable_ssl_verify;
    } else if (scope.link_type === "kafka") {
      formData = setKafkaLinkApiParams(scope);
    } else if (scope.link_type === "http") {
      formData = setHttpLinkApiParams(scope);
    }

    return formData;
  }

  // An edit replaces the whole link, so a field left out here is removed.
  function setHttpLinkApiParams(scope) {
    var formData = { type: scope.link_type };
    var headers = parseHttpHeaders(scope.http_link.headers);
    if (scope.http_link.endpoint) {
      formData.endpoint = scope.http_link.endpoint;
    }
    if (headers) {
      formData.headers = JSON.stringify(headers);
    }
    if (scope.http_link.certificate) {
      formData.certificate = scope.http_link.certificate;
    }
    if (scope.http_link.auth_type === "basic") {
      formData.username = scope.http_link.username;
      formData.password = scope.http_link.password;
    } else if (scope.http_link.auth_type === "bearer") {
      formData.bearerToken = scope.http_link.bearer_token;
    } else if (scope.http_link.auth_type === "oauth2") {
      formData.oauthTokenUri = scope.http_link.oauth_token_uri;
      formData.oauthClientId = scope.http_link.oauth_client_id;
      formData.oauthClientSecret = scope.http_link.oauth_client_secret;
      if (scope.http_link.oauth_allowed_scopes) {
        formData.oauthAllowedScopes = scope.http_link.oauth_allowed_scopes;
      }
    }
    return formData;
  }

  // One "Name: value" per line, as the dialog's pattern admits; null if none.
  function parseHttpHeaders(text) {
    var headers = null;
    (text || "").split("\n").forEach(function (line) {
      var colon = line.indexOf(":");
      if (colon > 0) {
        headers = headers || {};
        headers[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
      }
    });
    return headers;
  }

  function convertAPIdataToDialogScope(apiData, scope) {
    scope.link_name = apiData.name;
    scope.link_type = apiData.type;
    scope.dataverse = apiData.dataverse;
    if (apiData.type == "couchbase") {
      scope.couchbase_link.hostname = apiData.activeHostname;
      scope.couchbase_link.prevent_redirects = apiData.preventRedirects;

      // none and half encryption types
      if (['none', 'half'].includes(apiData.encryption)) {
        scope.couchbase_link.username = apiData.username;
        scope.couchbase_link.password = "";
        scope.couchbase_link.encryption_type = apiData.encryption;
      }

      // full encryption type
      if (apiData.encryption == 'full') {
        scope.couchbase_link.certificates = apiData.certificates.slice();  // copy-by-value of certificates

        // full encryption using username, password and cluster certificate
        if (apiData.username) {
          scope.couchbase_link.username = apiData.username;
          scope.couchbase_link.password = "";
          scope.couchbase_link.encryption_type = 'full_password';
        } else {
          // full encryption using client certificate and key
          scope.couchbase_link.client_certificate = apiData.clientCertificate;
          scope.couchbase_link.client_key = "";
          scope.couchbase_link.encryption_type = 'full_client_certificate';

          // full encryption using encrypted client certificate and key
          if (apiData.clientKeyPassphrase) {
            scope.couchbase_link.client_key_passphrase = {};
            scope.couchbase_link.client_key_passphrase.type = apiData.clientKeyPassphrase.type;
            scope.couchbase_link.encryption_type = 'full_encrypted_client_certificate';

            // plain encryption
            if (apiData.clientKeyPassphrase.type == 'plain') {
              scope.couchbase_link.client_key_passphrase.password = "";
            }

            // rest encryption
            if (apiData.clientKeyPassphrase.type == 'rest') {
              scope.couchbase_link.client_key_passphrase.https_opts = {};
              scope.couchbase_link.client_key_passphrase.url = apiData.clientKeyPassphrase.url;
              scope.couchbase_link.client_key_passphrase.timeout = apiData.clientKeyPassphrase.timeout;
              scope.couchbase_link.client_key_passphrase.https_opts.verify_peer = apiData.clientKeyPassphrase.httpsOpts.verifyPeer;
              scope.couchbase_link.client_key_passphrase.http_headers = [];
              if (apiData.clientKeyPassphrase.headers != null) {
                for (const name in apiData.clientKeyPassphrase.headers) {
                  let value;
                  if (name.toLowerCase() == 'authorization') {
                    // Authorization values are redacted in the REST response; clear the redacted value for the form
                    value = ''
                  } else {
                    value = apiData.clientKeyPassphrase.headers[name];
                  }
                  scope.couchbase_link.client_key_passphrase.http_headers.push({"name": name, "value": value});
                }
              }
              if (scope.couchbase_link.client_key_passphrase.http_headers.length == 0) {
                scope.couchbase_link.client_key_passphrase.http_headers.push({"name": '', "value": ''});
              }
            }
          }
        }
      }
    } else if (apiData.type === "s3") {
      // Based on the retrieved data, set the correct auth_type
      if (apiData.roleArn) {
        scope.s3_link.auth_type = "crossaccounttrust";
        if (apiData.instanceProfile) {
          scope.s3_link.assumed_role_credentials = "instanceprofile";
        } else if (apiData.accessKeyId) {
          scope.s3_link.assumed_role_credentials = "accesskeys";
        }
      } else if (apiData.instanceProfile) {
        scope.s3_link.auth_type = "instanceprofile";
      } else if (apiData.accessKeyId) {
        scope.s3_link.auth_type = "accesskeys";
      } else {
        scope.s3_link.auth_type = "anonymous";
      }

      // Check if the region is in the standard list; if not, treat it as "Other"
      if (cwQueryService.awsRegions.includes(apiData.region)) {
        scope.s3_link.region = apiData.region;
        scope.s3_link.other_region = "";
      } else {
        scope.s3_link.region = "Other";
        scope.s3_link.other_region = apiData.region;
      }
      scope.s3_link.cross_region = apiData.crossRegion;
      scope.s3_link.path_style_addressing = apiData.pathStyleAddressing;
      scope.s3_link.override_checksum_behavior = !!apiData.checksumBehavior;
      scope.s3_link.checksum_behavior = scope.s3_link.override_checksum_behavior
          ? apiData.checksumBehavior : "when_required";
      scope.s3_link.override_input_stream_type = !!apiData.inputStreamType;
      scope.s3_link.input_stream_type = scope.s3_link.override_input_stream_type
          ? apiData.inputStreamType : "classic";
      scope.s3_link.override_change_detection_mode = !!apiData.changeDetectionMode;
      scope.s3_link.change_detection_mode = scope.s3_link.override_change_detection_mode
          ? apiData.changeDetectionMode : "none";
      scope.s3_link.disable_ssl_verify = !!apiData.disableSslVerify;
      scope.s3_link.endpoint = apiData.serviceEndpoint;
      scope.s3_link.certificates = (apiData.certificates || []).join("\n");
      scope.s3_link.access_key_id = apiData.accessKeyId;
      scope.s3_link.secret_access_key = "";
      scope.s3_link.session_token = "";
      scope.s3_link.role_arn = apiData.roleArn;
      scope.s3_link.external_id = apiData.externalId;
    } else if (apiData.type === "azureblob" || apiData.type === "azuredatalake") {
      // Based on the retrieved data, set the correct auth_type
      if (apiData.accountName) {
        scope.azure_link.auth_type = "sharedkey";
      } else if (apiData.sharedAccessSignature) {
        scope.azure_link.auth_type = "sharedaccesssignature";
      } else if (apiData.managedIdentity) {
        scope.azure_link.auth_type = "managedidentity";
      } else if (apiData.clientSecret) {
        scope.azure_link.auth_type = "clientsecret";
      } else {
        scope.azure_link.auth_type = "anonymous";
      }

      scope.azure_link.endpoint = apiData.endpoint;
      scope.azure_link.disable_ssl_verify = !!apiData.disableSslVerify;
      scope.azure_link.account_name = apiData.accountName;
      scope.azure_link.account_key = "";
      scope.azure_link.shared_access_signature = "";
      scope.azure_link.client_id = apiData.clientId;
      scope.azure_link.tenant_id = apiData.tenantId;
      scope.azure_link.client_secret = "";
      scope.azure_link.client_certificate = "";
      scope.azure_link.client_certificate_password = "";
    } else if (apiData.type === "gcs") {
      if (apiData.applicationDefaultCredentials) {
        scope.gcs_link.auth_type = "applicationdefaultcredentials"
      }
      else if (apiData.jsonCredentials) {
        scope.gcs_link.auth_type = "jsoncredentials";
      } else {
        scope.gcs_link.auth_type = "anonymous";
      }

      scope.gcs_link.endpoint = apiData.endpoint;
      scope.gcs_link.disable_ssl_verify = !!apiData.disableSslVerify;
      scope.gcs_link.json_credentials = "";
    } else if (apiData.type === "kafka") {
      if (apiData.kafkaClusterDetails) {
        const kafkaDetails = apiData.kafkaClusterDetails;
        scope.kafka_link.vendor = kafkaDetails.vendor;
        scope.kafka_link.bootstrap_servers = kafkaDetails.brokersUrl || '';
        scope.kafka_link.confluent_auth = kafkaDetails.authenticationDetails?.authenticationType || 'PLAIN';
        scope.kafka_link.confluent_tls_enable = kafkaDetails.authenticationDetails?.encryptionType === 'TLS';
        scope.kafka_link.username = kafkaDetails.authenticationDetails?.credentials?.apiKey || '';
        // Note: password/apiSecret is not returned from API for security
        scope.kafka_link.password = '';
      }

      if (apiData.schemaRegistryDetails) {
        const schemaDetails = apiData.schemaRegistryDetails;
        scope.kafka_link.schema_registry_enable = true;
        scope.kafka_link.schema_registry_url = schemaDetails.connectionFields?.schemaRegistryURL || '';
        // Parse credentials if available
        const credentials = schemaDetails.connectionFields?.schemaRegistryCredentials || '';
        if (credentials.includes(':')) {
          const [apiKey] = credentials.split(':');
          scope.kafka_link.schema_registry_api_key = apiKey;
        }
        // Note: schema_registry_api_secret is not returned from API for security
        scope.kafka_link.schema_registry_api_secret = '';
      } else {
        scope.kafka_link.schema_registry_enable = false;
      }
    } else if (apiData.type === "http") {
      setHttpLinkDialogParams(apiData, scope);
    }
  }

  function setHttpLinkDialogParams(apiData, scope) {
    if (apiData.username) {
      scope.http_link.auth_type = "basic";
      scope.http_link.username = apiData.username;
    } else if (apiData.bearerToken) {
      scope.http_link.auth_type = "bearer";
    } else if (apiData.oauthTokenUri) {
      scope.http_link.auth_type = "oauth2";
      scope.http_link.oauth_token_uri = apiData.oauthTokenUri;
      scope.http_link.oauth_client_id = apiData.oauthClientId;
      scope.http_link.oauth_allowed_scopes = apiData.oauthAllowedScopes || "";
    } else {
      scope.http_link.auth_type = "anonymous";
    }
    scope.http_link.endpoint = apiData.endpoint || "";
    scope.http_link.certificate = apiData.certificate || "";
    // Sensitive fields are not returned by the API
    scope.http_link.password = "";
    scope.http_link.bearer_token = "";
    scope.http_link.oauth_client_secret = "";
    // headers come back redacted whole, names too, so they have to be typed again
    scope.http_link.headers = "";
    scope.http_link.has_hidden_headers = !!apiData.headers;
  }

  //
  // load state from storage if possible
  //

  loadStateFromStorage();

  //
  // all done creating the service, now return it
  //

  return cwQueryService;
}
