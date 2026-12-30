/*
Copyright 2017-Present Couchbase, Inc.

Use of this software is governed by the Business Source License included in
the file licenses/BSL-Couchbase.txt.  As of the Change Date specified in that
file, in accordance with the Business Source License, use of this software will
be governed by the Apache License, Version 2.0, included in the file
licenses/APL2.txt.
*/

import _ from "lodash";
import ace from 'ace/ace-wrapper';
import saveAs from "file-saver";

import {BehaviorSubject} from 'rxjs';

import cwPrefsDialogTemplate from "./cw_prefs_dialog.html";
import cwFileDialogTemplate from "./cw_file_dialog.html";
import cwUnifiedFileDialogTemplate from "./cw_unified_file_dialog.html";
import cwHistoryDialogTemplate from "./cw_history_dialog.html";
import cwCbasLinkDialogTemplate from "./cw_cbas_link_dialog.html";
import cwCbasLinkTestDialogTemplate from "./cw_cbas_link_test_dialog.html";
import cwCbasMapCollectionsDialogTemplate from "./cw_cbas_map_collections_dialog.html";
import cwCbasDatasetDialogTemplate from "./cw_cbas_dataset_dialog.html";
import cwCbasDatabaseDialogTemplate from "./cw_cbas_database_dialog.html";
import cwCbasScopeDialogTemplate from "./cw_cbas_scope_dialog.html";
import cwCbasCollectionDialogTemplate from "./cw_cbas_collections_dialog.html";
import cwCbasCatalogDialogTemplate from "./cw_cbas_catalog_dialog.html";
import cwCbasIcebergCollectionDialogTemplate from "./cw_cbas_iceberg_collection_dialog.html";

import { FormControl, FormGroup }         from '@angular/forms';

export default cbasController;
cbasController.$inject = ["$rootScope", "$stateParams", "$uibModal", "$timeout", "cwQueryService", "validateCbasService", "mnPools", "$scope", "cwConstantsService", "mnPoolDefault", "mnAlertsService", "mnServersService", "$interval", "qwJsonCsvService", "qwCollectionsService", "qwDialogService"];
function cbasController($rootScope, $stateParams, $uibModal, $timeout, cwQueryService, validateCbasService, mnPools, $scope, cwConstantsService, mnPoolDefault, mnAlertsService, mnServersService, $interval, qwJsonCsvService, qwCollectionsService, qwDialogService) {
    var qc = this;
    var statsRefreshInterval = 5000;
    var toggleInputEditor = _.throttle(toggleInputEditorInner, 100, {trailing: true});
    const scopesSource = "ui_scopes";
    const mapCollectionsSource = "ui_map";

  function collapseInputEditor() {
      toggleInputEditor(false);
    }
    function expandInputEditor() {
      toggleInputEditor(true);
    }

    qc.isDeveloperPreview = function() {return cwQueryService.pools.isDeveloperPreview;};

    //console.log("Start controller at: " + new Date().toTimeString());

    //
    // current UI version number
    //

    qc.version = "1.0.8 (DP 8)";

    //
    // alot of state is provided by the cwQueryService
    //

    qc.dataverses = cwQueryService.dataverses;    // dataverses
    qc.databases =  cwQueryService.databases;     // databases

    qc.shadows = cwQueryService.shadows;                // shadow datasets on cluster
    qc.clusterBuckets = cwQueryService.clusterBuckets; // all cluster buckets
    qc.gettingBuckets = cwQueryService.gettingBuckets;  // busy retrieving?
    qc.updateBuckets = cwQueryService.updateBuckets;    // function to update
    qc.lastResult = cwQueryService.getResult(); // holds the current query and result
    //qc.limit = cwQueryService.limit;            // automatic result limiter
    qc.executingQuery = cwQueryService.executingQuery;
    qc.emptyQuery = function () {
      return (cwQueryService.getResult().query.length == 0);
    };
    qc.emptyResult = cwQueryService.emptyResult;
    qc.planFormat = cwQueryService.planFormat;
    qc.datasetDisconnectedState = cwQueryService.datasetDisconnectedState;
    qc.datasetUnknownState = cwQueryService.datasetUnknownState;
    qc.externalDatasetState = cwQueryService.externalDatasetState;
    qc.isAllowedMultiStatement = cwQueryService.isAllowedMultiStatement;

    qc.toggleFullscreen = toggleFullscreen;
    qc.fullscreen = false;
    qc.toggleFullscreen = toggleFullscreen;
    qc.scopeNames = cwQueryService.scopeNames;
    qc.databaseNames = cwQueryService.databaseNames;
    qc.filteredDatabaseNames = cwQueryService.filteredDatabaseNames;
    qc.filteredScopes = cwQueryService.filteredScopes;

    qc.atLeast70 = cwQueryService.atLeast70;
    qc.atLeast71 = cwQueryService.atLeast71;
    qc.atLeast72 = cwQueryService.atLeast72;

    // functions for connecting dataverses to links and datasets
    qc.getGlobalLinks = getGlobalLinks;
    qc.getLinksInDataverse = getLinksInDataverse;
    qc.getCatalogs = getCatalogs;
    qc.getLocalLink = getLocalLink;
    qc.getDatasetsInLink = getDatasetsInLink;
    qc.getLinkFreshness = cwQueryService.getLinkFreshness;
    qc.getLinkBucketsDown = cwQueryService.getLinkBucketsDown;
    // the last figures stay on screen while they are out of date, but greyed out (MB-75896)
    var dimmedStyle = {opacity: 0.5}, normalStyle = {};
    // a collection's icon pulses while it takes updates, unless the figures saying so are stale or
    // failing, and never over the warning of a collection that is not ingesting
    // no full answer has said anything of this collection yet: before the first, or newly created.
    // A collection on a link that is down has its warning instead; and with no ingestion status to
    // see at all, nothing is waiting on one.
    qc.isStatusUnknown = function (shadow) {
      return !!shadow.LinkName && !shadow.external && shadow.statusKnown !== true &&
          shadow.remaining !== cwQueryService.datasetDisconnectedState &&
          qc.validated.canAccessStats() && !cwQueryService.ingestionStatus.forbidden;
    };
    qc.isIngesting = function (shadow) {
      var status = cwQueryService.ingestionStatus;
      return shadow.flowing === true && !status.stale && !status.error &&
          shadow.remaining !== cwQueryService.datasetDisconnectedState;
    };
    qc.ingestionStatusStyle = function () {
      var status = cwQueryService.ingestionStatus;
      return status && (status.stale || status.error) ? dimmedStyle : normalStyle;
    };
    qc.freshnessTooltip = "How long ago the oldest change in KV that analytics has not yet ingested was made. " +
      "It is sampled from KV every <code>dcpFreshnessSampleInterval</code> seconds (5 by default), so it can read " +
      "short by up to that interval, and it is not shown while the link is disconnected.";
    qc.getDatasetsInScope = getDatasetsInScope;
    qc.isGlobalLinks = isGlobalLinks;
    qc.isIcebergTable = cwConstantsService.isIcebergTable;
    // table formats (delta, iceberg) are stored as 'table-format', file formats as 'format'
    qc.externalFormat = function (shadow) {
      return shadow.format || shadow['table-format'];
    };

    // some functions for handling query history, going backward and forward

    qc.prev = prevResult;
    qc.next = nextResult;
    qc.stopPropagation = stopPropagation;

    qc.hasNext = cwQueryService.hasNextResult;
    qc.hasPrev = cwQueryService.hasPrevResult;

    qc.canCreateBlankQuery = cwQueryService.canCreateBlankQuery;

    qc.getCurrentIndex = cwQueryService.getCurrentIndex;
    qc.clearHistory = cwQueryService.clearHistory;

    qc.historyMenu = edit_history;

    qc.result_subject = new BehaviorSubject();

    // variable and code for managing the choice of output format in different tabs

    qc.selectTab = selectTab;
    qc.isSelected = cwQueryService.isSelected;

    qc.status_success = cwQueryService.status_success;
    qc.status_fail = cwQueryService.status_fail;
    qc.status_partial = cwQueryService.status_partial;
    qc.qqs = cwQueryService;

    //
    // options for the two editors, query and result
    //

    qc.aceInputLoaded = aceInputLoaded;
    qc.aceInputChanged = aceInputChanged;
    qc.aceOutputLoaded = aceOutputLoaded;
    qc.aceOutputChanged = aceOutputChanged;

    qc.acePlanLoaded = acePlanLoaded;
    qc.acePlanChanged = acePlanChanged;
    qc.userIntertest = 'editor';

    //
    // expand/collapse the analysis pane
    //

    qc.analysisExpanded = false;
    qc.toggleAnalysisSize = toggleAnalysisSize;

    //
    // functions for running queries and saving results
    //

    qc.query = query;
    qc.runAdviseOnLatest = runAdviseOnLatest;
    qc.save = save;
    qc.save_query = save_query;
    qc.unified_save = unified_save;
    qc.options = options;

    qc.load_query = load_query;

    qc.connectLink = connectLink;
    qc.disconnectLink = disconnectLink;

    qc.createNewLink = createNewLink;
    qc.createNewDatabase = createNewDatabase;
    qc.createNewScope = createNewScope;
    qc.createNewCollection = createNewCollection;
    qc.createNewCatalog = createNewCatalog;
    qc.createNewIcebergCollection = createNewIcebergCollection;
    qc.editLink = editLink;

    qc.mapCollections = mapCollections;
    qc.createNewDataset = createNewDataset;
    qc.dropDataset = dropDataset;
    qc.dropCatalog = dropCatalog;
    qc.dropView = dropView;
    qc.dropScope = dropScope;
    qc.dropDatabase = dropDatabase;
    qc.getDataverseInDatabase = getDataverseInDatabase;
    qc.getDatabaseScopeNames = databaseNamesToScopeNames;

    //
    // options for the two Ace editors, the input and the output
    //

    qc.aceInputOptions = {
      mode: cwConstantsService.queryMode,
      showGutter: true,
      onLoad: qc.aceInputLoaded,
      onChange: qc.aceInputChanged,
      $blockScrolling: Infinity
    };

    qc.aceOutputOptions = {
      mode: 'json',
      showGutter: true,
      useWrapMode: true,
      onLoad: qc.aceOutputLoaded,
      onChange: qc.aceOutputChanged,
      $blockScrolling: Infinity
    };

    qc.acePlanOptions = {
      mode: 'json',
      showGutter: true,
      useWrapMode: true,
      onLoad: qc.acePlanLoaded,
      onChange: qc.acePlanChanged,
      $blockScrolling: Infinity
    };

    //
    // Do we have a REST API to work with?
    //

    qc.validated = validateCbasService;
    qc.validNodes = [];

    //
    // error message when result is too large to display
    //

    qc.maxAceSize = cwConstantsService.maxAceSize;
    qc.maxSizeMsgJSON = "{\"error\": \"The JSON view is slow with results sized > " + qc.maxAceSize + " bytes. Try the table view or specifying a lower limit in your query.\"}";

    qc.showBigDatasets = false;     // allow the user to override the limit on showing big datasets

    qc.dataTooBig = dataTooBig;
    qc.setShowBigData = setShowBigData;
    qc.getBigDataMessage = getBigDataMessage;
    qc.getBigDataForUIMessage = getBigDataForUIMessage;


    // should we have the extra explain tabs?

    qc.autoExplain = cwConstantsService.autoExplain;

    qc.showBucketAnalysis = cwConstantsService.showBucketAnalysis;

    qc.showOptions = cwConstantsService.showOptions;

    qc.format = format;

    //
    // does the browser support file choosing?
    //

    qc.fileSupport = (window.File && window.FileReader && window.FileList && window.Blob);

    //
    // labels for bucket analysis pane
    qc.analysisFirstSection = cwConstantsService.analysisFirstSection;
    qc.analysisSecondSection = cwConstantsService.analysisSecondSection;
    qc.analysisThirdSection = cwConstantsService.analysisThirdSection;
    qc.bucketInsightsUpdateTriggers = cwConstantsService.bucketInsightsUpdateTriggers;
    // are we enterprise?

    qc.isEnterprise = mnPools.export.isEnterprise;

    qc.copyResultAsCSV = function () {
      copyResultAsCSV();
    };

    qc.copyMetrics = function () {
      if (!qc.lastResult.metrics) {
        return;
      }
      var metricsJson = JSON.stringify(qc.lastResult.metrics, null, 2);
      var copyElement = document.createElement("textarea");
      angular.element(document.body.append(copyElement));
      copyElement.value = metricsJson;
      copyElement.focus();
      copyElement.select();
      document.execCommand('copy');
      copyElement.remove();
    };

    qc.getMetricsAsHTML = function () {
      if (!qc.lastResult.metrics) {
        return "";
      }
      var metricsJson = JSON.stringify(qc.lastResult.metrics, null, 2);
      return "<pre class='margin-0'>" + metricsJson + "</pre>";
    };

    qc.showEmptyScopes = function() {return cwQueryService.showEmptyScopes;};
    qc.toggleEmptyScopes = function() {cwQueryService.showEmptyScopes = !cwQueryService.showEmptyScopes;};
    qc.scopeEmpty = function(dataverse) {
      if (!cwQueryService.globalLinks) {
        // a scope of the same name in another database is not this one
        return !cwQueryService.shadows.some(shadow => shadow.DataverseName == dataverse.DataverseName &&
            (!dataverse.DatabaseName || shadow.DatabaseName == dataverse.DatabaseName));
      }
      return !cwQueryService.shadows.some(shadow => shadow.linkDataverseName == dataverse.DataverseName) &&
            getLinksInDataverse(dataverse.DataverseName).length == 1;
    };

    // a database with no scope left once its empty scopes are hidden; worked out on each digest, like
    // scopeEmpty, so one reappears as soon as a collection is created in it
    qc.databaseEmpty = function(database) {
      return getDataverseInDatabase(database).every(qc.scopeEmpty);
    };

    // helper functions //
    qc.forceReload = forceReload;
    qc.lastResultWarnings = lastResultWarnings;
    qc.queryContextDatabase = cwConstantsService.defaultQueryContextDatabase;
    qc.queryContextScope = cwConstantsService.defaultQueryContextScope;

    $scope.$watch(() => qc.queryContextDatabase, function () {
      var scopes = $scope.qc &&
          $scope.qc.filteredScopes &&
          $scope.qc.filteredScopes[$scope.qc.queryContextDatabase];

      qc.queryContextScope = (Array.isArray(scopes) && scopes.length > 0)
          ? scopes[0]
          : cwConstantsService.defaultQueryContextScope;
    });
    $scope.$watch(() => cwQueryService.loadingBuckets, function () {
      if (!$scope.qc.filteredScopes[$scope.qc.queryContextDatabase] ||
          !$scope.qc.filteredScopes[$scope.qc.queryContextDatabase].includes($scope.qc.queryContextScope)) {
        // reset the query context to Default/Default in the event it becomes invalid
        $scope.qc.queryContextDatabase = cwConstantsService.defaultQueryContextDatabase;
        $scope.qc.queryContextScope = cwConstantsService.defaultQueryContextScope;
      }
    });
    //
    // call the activate method for initialization
    //

    activate();

    //
    // Is the data too big to display for the selected results pane?
    //

    function dataTooBig() {
      switch (cwQueryService.outputTab) {
        case 1:
          return (qc.lastResult.resultSize / qc.maxAceSize) > 1.1;
      }
	return(false);
    }

    //
    // get a string to describe why the dataset is large
    //

    function getBigDataMessage() {
      var fraction;
      switch (cwQueryService.outputTab) {
        case 1:
          fraction = qc.lastResult.resultSize / qc.maxAceSize;
          break;
      default:
	  return("");
      }
      var timeEstimate = Math.round(fraction * 2.5);
      var timeUnits = "seconds";
      if (timeEstimate > 60) {
        timeEstimate = Math.round(timeEstimate / 60);
        timeUnits = "minutes";
      }
      var message = "The current dataset, " + qc.lastResult.resultSize + " " +
        "bytes, is too large to display quickly.<br>Using a lower limit or a more " +
        "specific where clause in your query can reduce result size. Rendering " +
        "might freeze your browser for " + timeEstimate + " to " + timeEstimate * 4 +
        " " + timeUnits + " or more. ";

      if (cwQueryService.outputTab != 1) {
        message += "The JSON view is about 10x faster. ";
      }

      return (message);
    }

    function setShowBigData(show) {
      qc.showBigDatasets = show;
    }

  //
  // get a string to describe why the dataset is too large for UI
  //

  function getBigDataForUIMessage() {
    var message = "The statement results are larger than the workbench limit of " +
      cwConstantsService.maxSizeForUI / (2 ** 20) + "MB and cannot be displayed.<br>" +
      "Please use another client product to access them.";

    return (message);
  }

    //
    // change the tab selection
    //

    function selectTab(tabNum) {
      if (qc.isSelected(tabNum))
        return; // avoid noop

      qc.showBigDatasets = false;
      cwQueryService.selectTab(tabNum);
    };

    //
    // we need to define a wrapper around qw_query_server.nextResult, because if the
    // user creates a new blank query, we need to refocus on it.
    //

    function stopPropagation($event) {
      $event.stopPropagation();
    }

    function nextResult($event) {
      stopPropagation($event);
      qc.showBigDatasets = false;
      cwQueryService.nextResult();
      qc.result_subject.next(cwQueryService.getPastQueries()[cwQueryService.getCurrentIndexNumber()]);
    }

    function prevResult($event) {
      stopPropagation($event);
      qc.showBigDatasets = false;
      cwQueryService.prevResult();
      qc.result_subject.next(cwQueryService.getPastQueries()[cwQueryService.getCurrentIndexNumber()]);
    }

    //
    // manage the ACE code editors for query input and JSON output
    //

    var endsWithSemi = /;\s*$/i;

    function aceInputChanged(e) {
      //console.log("input changed, action: " + JSON.stringify(e[0]));
      //console.log("current session : " + JSON.stringify(qc.inputEditor.getSession()));
      // show a placeholder when nothing has been typed
      var curSession = qc.inputEditor.getSession();
      var noText = curSession.getValue().length == 0;
      var emptyMessageNode = qc.inputEditor.renderer.emptyMessageNode;

      // when the input is changed, clear all the markers
      curSession.clearAnnotations();
      if (qc.markerIds) {
        for (var i = 0; i < qc.markerIds.length; i++)
          curSession.removeMarker(qc.markerIds[i]);
        qc.markerIds.length = 0;
      }

      //console.log("Notext: " +noText + ", emptyMessageNode: " + emptyMessageNode);
      if (noText && !emptyMessageNode) {
        emptyMessageNode = qc.inputEditor.renderer.emptyMessageNode = document.createElement("div");
        emptyMessageNode.innerText = "Enter a query here.";
        emptyMessageNode.className = "ace_invisible ace_emptyMessage";
        emptyMessageNode.style.padding = "0 5px";
        qc.inputEditor.renderer.scroller.appendChild(emptyMessageNode);
      } else if (!noText && emptyMessageNode) {
        qc.inputEditor.renderer.scroller.removeChild(emptyMessageNode);
        qc.inputEditor.renderer.emptyMessageNode = null;
      }

      qc.inputEditor.$blockScrolling = Infinity;

      // for inserts, by default move the cursor to the end of the insert

      if (e[0].action === 'insert') {
        qc.inputEditor.moveCursorToPosition(e[0].end);
        expandInputEditor();

        // if they pasted more than one line, and we're at the end of the editor, trim
        var pos = qc.inputEditor.getCursorPosition();
        var line = qc.inputEditor.getSession().getLine(pos.row);
        if (e[0].lines && e[0].lines.length > 1 && e[0].lines[0].length > 0 &&
          pos.row == (qc.inputEditor.getSession().getLength() - 1) &&
          pos.column == line.length)
          qc.lastResult.query = qc.lastResult.query.trim();

        // if they hit enter and the query ends with a semicolon, run the query
        if (cwConstantsService.autoExecuteQueryOnEnter && // auto execute enabled
          pos.row == (qc.inputEditor.getSession().getLength() - 1) && // cursor at last line
          containsValidStatements(curSession.getValue()) && // valid single/multi-statements
          e[0].lines && e[0].lines.length == 2 && // <cr> marked by two empty lines
          e[0].lines[0].length == 0 &&
          e[0].lines[1].length == 0 &&
          e[0].start.column > 0 && // and the previous line wasn't blank
          curSession.getLine(e[0].start.row).trim()[curSession.getLine(e[0].start.row).trim().length - 1] === ';' &&
          endsWithSemi.test(qc.lastResult.query))
          qc.query();
      }

    };

    //
    // initialize the query editor
    //

    var langTools = ace.require("ace/ext/language_tools");
    var autocomplete = ace.require("ace/autocomplete");
    var mode_sql_plus_plus;

    function aceInputLoaded(_editor) {
      mode_sql_plus_plus = ace.require("ace/mode/sql-plus-plus");
      _editor.$blockScrolling = Infinity;
      _editor.setFontSize('13px');
      _editor.renderer.setPrintMarginColumn(false);
      _editor.setReadOnly(qc.executingQuery.busy);

      if (/^((?!chrome).)*safari/i.test(navigator.userAgent))
        _editor.renderer.scrollBarV.width = 20; // fix for missing scrollbars in Safari

      qc.inputEditor = _editor;

      _editor.on("focus", expandInputEditor);

      //
      // only support auto-complete if we're in enterprise mode
      //

      if (mnPools.export.isEnterprise) {
        // make autocomplete work with 'tab', and auto-insert if 1 match
        autocomplete.Autocomplete.startCommand.bindKey = "Ctrl-Space|Ctrl-Shift-Space|Alt-Space|Tab";
        autocomplete.Autocomplete.startCommand.exec = autocomplete_exec;
        // enable autocomplete
        _editor.setOptions({
          enableBasicAutocompletion: true,
          minLines: 3,
          maxLines: Infinity
        });
        // add completer that works with path expressions with '.'
        langTools.setCompleters([identifierCompleter, langTools.keyWordCompleter]);
      }

      focusOnInput();

      //
      // make the query editor "catch" drag and drop files
      //

      angular.element(document.querySelector('.wb-query-editor'))
        .off('dragover', handleDragOver)
        .on('dragover', handleDragOver)
        .off('drop', handleFileDrop)
        .on('drop', handleFileDrop);
    };

    //
    // format the contents of the query field
    //

    function format() {
      qc.lastResult.query = mode_sql_plus_plus.Instance.format(qc.lastResult.query, 2);
    }

    // this function is used for autocompletion of dynamically known names such
    // as bucket names, field names, and so on. We only want to return items that
    // either start with the prefix, or items where the prefix follows a '.'
    // (meaning that the prefix is a field name from a path

    var identifierCompleter = {
      getCompletions: function (editor, session, pos, prefix, callback) {
        //console.log("Completing: *" + prefix + "*");

        var results = [];
        var modPrefix = '.' + prefix;
        var modPrefix2 = '`' + prefix;
        for (var i = 0; i < cwQueryService.autoCompleteArray.length; i++) {
          //console.log("  *" + cwQueryService.autoCompleteArray[i].caption + "*");
          if (_.startsWith(cwQueryService.autoCompleteArray[i].caption, prefix) ||
            cwQueryService.autoCompleteArray[i].caption.indexOf(modPrefix) >= 0 ||
            cwQueryService.autoCompleteArray[i].caption.indexOf(modPrefix2) >= 0) {
            //console.log("    Got it, pushing: " + cwQueryService.autoCompleteArray[i]);
            results.push(cwQueryService.autoCompleteArray[i]);
          }
        }

        callback(null, results);
      },

      /*
       * We need to override the 'retrievePrecedingIdentifier' regex which treats path
       * expressions separated by periods as separate identifiers, when for the purpose
       * of autocompletion, we want to treat paths as a single identifier. We also need
       * to recognize backtick as part of an identifier.
       */

      identifierRegexps: [/[a-z\.`:A-Z_0-9\$\-\u00A2-\uFFFF]/]
    };

    //
    // for autocompletion, we want to override the 'exec' function so that autoInsert
    // is the default (i.e., if there is only one match, don't bother showing the menu).
    //

    var autocomplete_exec = function (editor) {
      if (!editor.completer)
        editor.completer = new autocomplete.Autocomplete();
      editor.completer.autoInsert = true;
      editor.completer.autoSelect = true;
      editor.completer.showPopup(editor);
      editor.completer.cancelContextMenu();
    };

    //
    // We want to be able to handle a file drop on the query editor. Default behavior
    // is to change the browser to a view of that file, so we need to override that
    //

    function handleDragOver(evt) {
      evt.stopPropagation();
      evt.preventDefault();
      evt.dataTransfer.dropEffect = 'copy';
    }

    //
    // When they drop the file, take the contents and put in the
    //
    function handleFileSelect() {
      loadQueryFileList(this.files);
    }


    function handleFileDrop(evt) {
      evt.stopPropagation();
      evt.preventDefault();

      var files = evt.dataTransfer.files; // FileList object.
      loadQueryFileList(files);
    }

    function loadQueryFileList(files) {
      // make sure we have a file
      if (files.length == 0)
        return;

      // make sure the file ends in .txt or .n1ql
      var file = files.item(0);
      if (!file.name.toLowerCase().endsWith(".n1ql") && !file.name.toLowerCase().endsWith(".txt")) {
        showErrorMessage("Can't load: " + file.name + ".\nQuery import only supports files ending in '.txt'")
        return;
      }

      // files is a FileList of File objects. load the first one into the editor, if any.
      var reader = new FileReader();
      reader.addEventListener("loadend", function () {
        addNewQueryContents(reader.result);
      });
      reader.readAsText(files[0]);
    }

    // when they click the Load Query button

    function load_query() {
      var loadQueryInput = angular.element(document.querySelector("#loadQuery"));
      loadQueryInput
        .val(null)
        .off('change', handleFileSelect)
        .on('change', handleFileSelect);

      loadQueryInput[0].click();
    }

    // bring the contents of a file into the query editor and history

    function addNewQueryContents(contents) {
      // move to the end of history
      cwQueryService.addNewQueryAtEndOfHistory(contents);
      qc.inputEditor.getSession().setValue(contents);
    }

    //
    // Initialize the output ACE editor
    //

    function aceOutputLoaded(_editor) {
      //console.log("AceOutputLoaded");
      _editor.$blockScrolling = Infinity;
      _editor.setReadOnly(true);
      _editor.renderer.setPrintMarginColumn(false); // hide page boundary lines

      if (/^((?!chrome).)*safari/i.test(navigator.userAgent))
        _editor.renderer.scrollBarV.width = 20; // fix for missing scrollbars in Safari

      qc.outputEditor = _editor;
    };

    function aceOutputChanged(e) {

      // show a placeholder when nothing has been typed
      var curSession = qc.outputEditor.getSession();
      var noText = curSession.getValue().length == 0;
      var emptyMessageNode = qc.outputEditor.renderer.emptyMessageNode;

      //console.log("Notext: " +noText + ", emptyMessageNode: " + emptyMessageNode);
      if (noText && !emptyMessageNode) {
        emptyMessageNode = qc.outputEditor.renderer.emptyMessageNode = document.createElement("div");
        emptyMessageNode.className = "ace_invisible ace_emptyMessage";
        emptyMessageNode.style.padding = "0 5px";
        qc.outputEditor.renderer.scroller.appendChild(emptyMessageNode);
      } else if (!noText && emptyMessageNode) {
        qc.outputEditor.renderer.scroller.removeChild(emptyMessageNode);
        qc.outputEditor.renderer.emptyMessageNode = null;
      }

    }

    function acePlanLoaded(_editor) {
      //console.log("AcePlanLoaded");
      qc.planEditor = _editor;
      _editor.$blockScrolling = Infinity;
      _editor.setReadOnly(true);
      _editor.renderer.setPrintMarginColumn(false); // hide page boundary lines

      if (/^((?!chrome).)*safari/i.test(navigator.userAgent))
        _editor.renderer.scrollBarV.width = 20; // fix for missing scrollbars in Safari

      //qc.outputEditor = _editor;
    }

    function acePlanChanged(e) {
      if (cwQueryService.planFormat === "json") {
        qc.planEditor.session.setMode("ace/mode/json");
      } else {
        qc.planEditor.session.setMode("ace/mode/text");
      }
      //e.$blockScrolling = Infinity;
    }

    //
    // called when the JSON output changes. We need to make sure the editor is the correct size,
    // since it doesn't auto-resize
    //

  function toggleInputEditorInner(expandMe) {
    if (!qc.inputEditor) {
      return;
    }
    if (expandMe) {
      let lineHeight = qc.inputEditor.renderer.lineHeight;
      let totalHeight = window.innerHeight;
      let desiredQuerylines = (totalHeight * 0.5 - 130) / lineHeight;
      qc.inputEditor.setOption('maxLines', Math.round(desiredQuerylines));
    } else {
      qc.inputEditor.setOption('maxLines', 3);
    }
  }

    //
    // make the focus go to the input field, so that backspace doesn't trigger
    // the browser back button
    //

    function focusOnInput() {
      if (qc.inputEditor && qc.inputEditor.focus)
        qc.inputEditor.focus();
    }

    //
    // functions for running queries and saving results to a file
    //

    function query(explainOnly) {
      // make sure there is a query to run
      if (qc.lastResult.query.trim().length == 0)
        return;

      // if a query is already running, we should cancel it
      if (qc.executingQuery.busy) {
        cwQueryService.cancelQuery();
        return;
      }

      // don't let the user edit the query while it's running
      qc.inputEditor.setReadOnly(true);

      // if the advise tab is active, switch back to the JSON results tab
      if (qc.isSelected(6))
        qc.selectTab(1);

      // remove trailing whitespace to keep query from growing, and avoid
      // syntax errors (query parser doesn't like \n after ;
      if (endsWithSemi.test(qc.lastResult.query))
        qc.lastResult.query = qc.lastResult.query.trim();

      var queryStr = qc.lastResult.query;

      // a batch holds its plans rather than what it returned, so running one goes back to the results
      if (!explainOnly && cwQueryService.realStatementCount(queryStr) > 1 &&
          (qc.isSelected(3) || qc.isSelected(4) || qc.isSelected(5)))
        qc.selectTab(1);

      //console.log("Running query: " + queryStr);
      // run the query and show a spinner

      if (qc.queryContextDatabase != null && qc.queryContextScope != null) {
        qc.lastResult.queryContext = "`" + qc.queryContextDatabase + "`.`" + qc.queryContextScope + "`";
      } else {
        qc.lastResult.queryContext = null;
      }
      var promise = cwQueryService.executeQuery(queryStr, qc.lastResult.query, cwQueryService.options, explainOnly, qc.lastResult.queryContext);

      if (promise) {
        // also have the input grab focus at the end
        promise.then(doneWithQuery, doneWithQuery);
      } else
        doneWithQuery();
    };

    //
    // run index advisor on the current query
    //

    function runAdviseOnLatest() {
      if (!qc.inputEditor) {
        return;
      }
      if (qc.lastResult.query.trim().length == 0)
        return;

      if (qc.executingQuery.busy) {
        cwQueryService.cancelQuery();
        return;
      }

      qc.selectTab(6);
      qc.inputEditor.setReadOnly(true);

      if (endsWithSemi.test(qc.lastResult.query))
        qc.lastResult.query = qc.lastResult.query.trim();

      if (qc.queryContextDatabase != null && qc.queryContextScope != null) {
        qc.lastResult.queryContext = "`" + qc.queryContextDatabase + "`.`" + qc.queryContextScope + "`";
      } else {
        qc.lastResult.queryContext = null;
      }

      var userQuery = qc.lastResult.query;
      if (cwQueryService.realStatementCount(userQuery) > 1) {
        qc.lastResult.isAdviseQuery = true;
        qc.lastResult.adviceText = "The Index Advisor is not available for a multi-statement request.";
        qc.lastResult.adviceDetails = {current: [], recommended: []};
        qc.inputEditor.setReadOnly(false);
        return;
      }

      var adviseQuery = /^\s*advise/gmi.test(userQuery) ? userQuery : cwQueryService.addAdvise(userQuery);
      var promise = cwQueryService.executeQuery(adviseQuery, userQuery, cwQueryService.options, false, qc.lastResult.queryContext);

      if (promise) {
        promise.then(doneWithQuery, doneWithQuery);
      } else {
        doneWithQuery();
      }
    };

    //
    // when a query finishes, we need to re-enable the query field, and try and put
    // the focus there
    //
    var aceRange = ace.require('ace/range').Range;

    function doneWithQuery() {
      // if there are possibly bad fields in the query, mark them
      var annotations = [];
      var markers = [];
      var markerIds = [];
      var session = qc.inputEditor.getSession();

      //console.log("Explain result: " + JSON.stringify(qc.lastResult.explainResult));
      //console.log("Explain result probs: " + JSON.stringify(qc.lastResult.explainResult.problem_fields));

      if (qc.lastResult && qc.lastResult.explainResult && qc.lastResult.explainResult.problem_fields &&
        qc.lastResult.explainResult.problem_fields.length > 0) {
        var lines = session.getLines(0, session.getLength() - 1);
        var fields = qc.lastResult.explainResult.problem_fields;

        var allFields = "";
        var field_names = [];

        for (var i = 0; i < fields.length; i++) {
          allFields += " " + fields[i].bucket + "." + fields[i].field.replace(/\[0\]/gi, "[]") + "\n";
          // find the final name in the field path, extracting any array expr
          var field = fields[i].field.replace(/\[0\]/gi, "");
          var lastDot = field.lastIndexOf(".");
          if (lastDot > -1)
            field = field.substring(lastDot);
          field_names.push(field);
        }

        // one generic warning for all unknown fields
        annotations.push(
          {
            row: 0, column: 0,
            text: "This query contains the following fields not found in the inferred schema for their bucket: \n" + allFields,
            type: "warning"
          });

        // for each line, for each problem field, find all matches and add an info annotation
        for (var l = 0; l < lines.length; l++)
          for (var f = 0; f < field_names.length; f++) {
            var startFrom = 0;
            var curIdx = -1;
            while ((curIdx = lines[l].indexOf(field_names[f], startFrom)) > -1) {
              markers.push({
                start_row: l,
                end_row: l,
                start_col: curIdx,
                end_col: curIdx + field_names[f].length
              });
              startFrom = curIdx + 1;
            }
          }
      }

      for (var i = 0; i < markers.length; i++)
        markerIds.push(session.addMarker(new aceRange(markers[i].start_row, markers[i].start_col,
          markers[i].end_row, markers[i].end_col),
          "ace_selection", "text"));

      if (annotations.length > 0)
        session.setAnnotations(annotations);
      else
        session.clearAnnotations();

      // now update everything
      qc.inputEditor.setReadOnly(false);
      qc.markerIds = markerIds;
      collapseInputEditor();

      // check if updating bucket insights is needed
      if (qc.lastResult.status == "success") {
        var queryStr = qc.lastResult.query.toUpperCase().replace(/ +(?= )/g,''); // remove multiple spaces
        for (var i = 0; i < qc.bucketInsightsUpdateTriggers.length; i++) {
          if (queryStr.includes(qc.bucketInsightsUpdateTriggers[i])) {
            qc.updateBuckets();
            break;
          }
        }
      }

      qc.result_subject.next(cwQueryService.getPastQueries()[cwQueryService.getCurrentIndexNumber()]);
    }

    //
    // save the results to a file. Here we need to use a scope to to send the file name
    // to the file name dialog and get it back again.
    //

    var dialogScope = $rootScope.$new(true);

    // default names for save and save_query
    dialogScope.data_file = {name: "data.json"};
    dialogScope.query_file = {name: "n1ql_query.txt"};
    dialogScope.file = {name: "output"};

    function options() {
      dialogScope.options = cwQueryService.clone_options();
      dialogScope.mode = "analytics";
      dialogScope.options.positional_parameters = [];
      dialogScope.options.named_parameters = [];

      // the named & positional parameters are values, convert to JSON
      if (cwQueryService.options.positional_parameters)
        for (var i = 0; i < cwQueryService.options.positional_parameters.length; i++)
          dialogScope.options.positional_parameters[i] =
            JSON.stringify(cwQueryService.options.positional_parameters[i]);

      if (cwQueryService.options.named_parameters)
        for (var i = 0; i < cwQueryService.options.named_parameters.length; i++) {
          dialogScope.options.named_parameters.push({
            name: cwQueryService.options.named_parameters[i].name,
            value: JSON.stringify(cwQueryService.options.named_parameters[i].value)
          });
        }


      var promise = $uibModal.open({
        template: cwPrefsDialogTemplate,
        scope: dialogScope
      }).result;

      // now save it
      promise.then(function success(res) {
        // any named or positional parameters are entered as JSON, and must be parsed into
        // actual values
        if (dialogScope.options.positional_parameters)
          for (var i = 0; i < dialogScope.options.positional_parameters.length; i++)
            dialogScope.options.positional_parameters[i] =
              JSON.parse(dialogScope.options.positional_parameters[i]);

        if (dialogScope.options.named_parameters)
          for (var i = 0; i < dialogScope.options.named_parameters.length; i++)
            dialogScope.options.named_parameters[i].value =
              JSON.parse(dialogScope.options.named_parameters[i].value);

        // mutate in place, so a reference to this object cannot go stale
        _.assign(cwQueryService.options, dialogScope.options);
      });

    }

    function save() {
      // can't save empty query
      if (qc.emptyResult())
        return;

      var isSafari = /^((?!chrome).)*safari/i.test(navigator.userAgent);

      // safari does'nt support saveAs
      if (isSafari) {
        var file = new Blob([qc.lastResult.result], {type: "text/json", name: "data.json"});
        saveAs(file, dialogScope.data_file.name);
        return;
      }

      // but for those that do, get a name for the file
      dialogScope.file_type = 'json';
      dialogScope.file = dialogScope.data_file;

      var promise = $uibModal.open({
        template: cwFileDialogTemplate,
        scope: dialogScope
      }).result;

      // now save it
      promise.then(function success(res) {
        //console.log("Promise, file: " + tempScope.file.name + ", res: " + res);
        var file = new Blob([qc.lastResult.result], {type: "text/json"});
        saveAs(file, dialogScope.file.name);
      });
    };


    //
    // save the current query to a file. Here we need to use a scope to to send the file name
    // to the file name dialog and get it back again.
    //

    function save_query() {
      // can't save an empty query
      if (qc.emptyQuery())
        return;

      var isSafari = /^((?!chrome).)*safari/i.test(navigator.userAgent);

      // safari does'nt support saveAs
      if (isSafari) {
        var file = new Blob([qc.lastResult.query], {type: "text/json", name: "data.json"});
        saveAs(file, dialogScope.query_file.name);
        return;
      }

      // but for those that do, get a name for the file
      dialogScope.file_type = 'query';
      dialogScope.file = dialogScope.query_file;

      var promise = $uibModal.open({
        template: cwFileDialogTemplate,
        scope: dialogScope
      }).result;

      // now save it
      promise.then(function success(res) {
        //console.log("Promise, file: " + tempScope.file.name + ", res: " + res);
        var file = new Blob([qc.lastResult.query], {type: "text/plain"});
        saveAs(file, dialogScope.file.name);
      });
    };

    //
    // going forward we will have a single file dialog that allows the user to select
    // "Results" or "Query"
    //

    function unified_save() {
      dialogScope.safari = /^((?!chrome).)*safari/i.test(navigator.userAgent);

      // but for those that do, get a name for the file
      dialogScope.file_type = 'query';
      dialogScope.file = dialogScope.file;
      dialogScope.file_options = [{kind: "json", label: "Query Results"}];
      if (qc.lastResult.query && qc.lastResult.query.length > 0)
        dialogScope.file_options.push({kind: "txt", label: "Query Statement"});
      dialogScope.selected = {item: 0};

      var promise = $uibModal.open({
        template: cwUnifiedFileDialogTemplate,
        scope: dialogScope
      }).result;

      // now save it
      promise.then(function success(res) {
        var file;
        var file_extension;

        if (dialogScope.selected.item == 0) {
          file = new Blob([qc.lastResult.result], {type: "text/json", name: "data.json"});
          file_extension = ".json";
        } else if (dialogScope.selected.item == 1) {
          file = new Blob([qc.lastResult.query], {type: "text/plain", name: "query.txt"});
          file_extension = ".txt";
        } else
          console.log("Error, no match");


        // safari does'nt support saveAs
        //if (dialogScope.safari) {
        //  saveAs(file,dialogScope.query_file.name + file_extension);
        //  return;
        //}
        //else
        saveAs(file, dialogScope.file.name + file_extension);
      });

    }

    //
    // save the current query to a file. Here we need to use a scope to to send the file name
    // to the file name dialog and get it back again.
    //

    function edit_history() {

      // history dialog needs a pointer to the query service
      dialogScope.pastQueries = cwQueryService.getPastQueries();
      dialogScope.select = function (index) {
        cwQueryService.setCurrentIndex(index);
      };
      dialogScope.isRowSelected = function (row) {
        return (row == cwQueryService.getCurrentIndexNumber());
      };
      dialogScope.isRowMatched = function (row) {
        return (_.indexOf(historySearchResults, row) > -1);
      };
      dialogScope.showRow = function (row) {
        return (historySearchResults.length == 0 || dialogScope.isRowMatched(row));
      };
      dialogScope.del = function () {
        cwQueryService.clearCurrentQuery();
        updateSearchResults();
      };
      // disable delete button if search results don't include selected query
      dialogScope.disableDel = function () {
        return searchInfo.searchText.length > 0 && !dialogScope.isRowMatched(cwQueryService.getCurrentIndexNumber());
      };
      dialogScope.delAll = function (close) {
        qwDialogService.showNoticeDialog("Delete All History",
          "Warning, this will delete the entire query history.")
          .then(
          function ok() {
            cwQueryService.clearHistory();
            close('ok');
          }, () => Promise.resolve("cancel"));

      };
      dialogScope.searchInfo = searchInfo;
      dialogScope.updateSearchResults = updateSearchResults;
      dialogScope.selectNextMatch = selectNextMatch;
      dialogScope.selectPrevMatch = selectPrevMatch;

      var promise = $uibModal.open({
        template: cwHistoryDialogTemplate,
        scope: dialogScope
      }).result;

      promise.then(function (result) {
        if (result === 'run') {
          query(false);
        }
      });

      // scroll the dialog's table
      $timeout(scrollHistoryToSelected, 100);

    }

    var historySearchResults = [];
    var searchInfo = {searchText: "", searchLabel: "search:"};

    function scrollHistoryToSelected() {
      var label = "qw_history_table_" + cwQueryService.getCurrentIndexNumber();
      var elem = document.getElementById(label);
      if (elem)
        elem.scrollIntoView();
      window.scrollTo(0, 0);
    }

    function updateSearchLabel() {
      if (searchInfo.searchText.trim().length == 0)
        searchInfo.searchLabel = "search:";
      else
        searchInfo.searchLabel = historySearchResults.length + " matches";
    }

    function updateSearchResults() {
      var history = cwQueryService.getPastQueries();
      // reset the history
      var searchText = searchInfo.searchText.toLowerCase();
      historySearchResults.length = 0;
      if (searchInfo.searchText.trim().length > 0)
        for (var i = 0; i < history.length; i++) {
          //console.log("  comparing to: " + history[i].query)
          if (history[i].query.toLowerCase().indexOf(searchText) > -1)
            historySearchResults.push(i);
        }

      updateSearchLabel();

      if (historySearchResults.length == 0)
        scrollHistoryToSelected();
    }

    // get the next/previous query matching the search results

    function selectNextMatch() {
      var curMatch = cwQueryService.getCurrentIndexNumber();

      // nothing to do if no search results
      if (historySearchResults.length == 0)
        return;

      // need to find the value in the history array larger than the current selection, or wrap around
      for (var i = 0; i < historySearchResults.length; i++)
        if (historySearchResults[i] > curMatch) {
          cwQueryService.setCurrentIndex(historySearchResults[i]);
          scrollHistoryToSelected();
          return;
        }

      // if we get this far, wrap around to the beginning
      cwQueryService.setCurrentIndex(historySearchResults[0]);
      scrollHistoryToSelected();
    }

    function selectPrevMatch() {
      var curMatch = cwQueryService.getCurrentIndexNumber();

      // nothing to do if no search results
      if (historySearchResults.length == 0)
        return;

      // need to find the last value in the history array smaller than the current selection, or wrap around
      for (var i = historySearchResults.length - 1; i >= 0; i--)
        if (historySearchResults[i] < curMatch) {
          cwQueryService.setCurrentIndex(historySearchResults[i]);
          scrollHistoryToSelected();
          return;
        }

      // if we get this far, wrap around to the beginning
      cwQueryService.setCurrentIndex(historySearchResults[historySearchResults.length - 1]);
      scrollHistoryToSelected();
    }

    //
    // toggle the size of the analysis pane
    //

    function toggleAnalysisSize() {
      qc.analysisExpanded = !qc.analysisExpanded;
    }

  //
  // hide & show the bucket insights pane for a full-screen view of the wb
  //

  function toggleFullscreen() {
    mnPoolDefault.setHideNavSidebar(!qc.fullscreen);
    qc.fullscreen = !qc.fullscreen;
  }

    //
    // show an error dialog
    //

    function showErrorMessage(message) {
      qwDialogService.showErrorDialog("Error",message,null,true)
        .then(() => Promise.resolve("success"),
          () => Promise.resolve("cancel"));
    }

    //
    // when the cluster nodes change, test to see if it's a significant change. if so,
    // update the list of nodes.
    //

    var prev_active_nodes = null;

    function nodeListsEqual(one, other) {
      if (!_.isArray(one) || !_.isArray(other))
        return (false);

      if (one.length != other.length)
        return (false);

      for (var i = 0; i < one.length; i++) {
        if (!(_.isEqual(one[i].clusterMembership, other[i].clusterMembership) &&
          _.isEqual(one[i].hostname, other[i].hostname) &&
          _.isEqual(one[i].services, other[i].services) &&
          _.isEqual(one[i].status, other[i].status)))
          return false;
      }
      return (true);
    }


    //
    // get the latest valid nodes for query
    //

    function updateValidNodes() {
      qc.validNodes = mnPoolDefault.getUrlsRunningService(mnPoolDefault.latestValue().value.nodes, "cbas", null);
    }


    function copyResultAsCSV() {
      var csv = qwJsonCsvService.convertDocArrayToTSV(qc.lastResult.data);

      // error check
      if (!csv || csv.length == 0) {
        showErrorMessage("Unable to create tab-separated values, perhaps source data is not an array.");
        return;
      }

      // create temp element
      var copyElement = document.createElement("textarea");
      angular.element(document.body.append(copyElement));
      copyElement.value = csv;
      copyElement.focus();
      copyElement.select();
      document.execCommand('copy');
      copyElement.remove();
    }

    //
    // let's start off with a list of the buckets
    //

    function activate() {

      // if we receive a query parameter, and it's not the same as the current query,
      // insert it at the end of history
      if (_.isString($stateParams.query) && $stateParams.query.length > 0 &&
        $stateParams.query != qc.lastResult.query) {
        cwQueryService.addNewQueryAtEndOfHistory($stateParams.query);
      }

      //
      // make sure we stay on top of the latest query nodes
      //

      updateValidNodes();

      let nodesChangedUnsubscribe = $rootScope.$on("nodesChanged", function () {
        mnServersService.getNodes().then(function (nodes) {
          if (prev_active_nodes && !nodeListsEqual(prev_active_nodes, nodes.active)) {
            updateValidNodes();
          }
          prev_active_nodes = nodes.active;
        });
      });

      $scope.changeExpandShadow = function (shadow) {
        shadow.expanded = !shadow.expanded;
      }

      // if we receive a query parameter, and it's not the same as the current query,
      // insert it at the end of history
      if (_.isString($stateParams.query) && $stateParams.query.length > 0 &&
        $stateParams.query != qc.lastResult.query) {
        cwQueryService.addNewQueryAtEndOfHistory($stateParams.query);
      }

      angular.element(document).on('keydown', handleKeydown);
      angular.element(document).on('click', collapseInputEditor);
      angular.element(window).on('resize', expandInputEditor);

      // schedule a timer to poll analytics stats
      if (!cwQueryService.pollShadowingStats) {
        cwQueryService.pollShadowingStats = $interval(function () {
          $rootScope.$broadcast("pollAnalyticsShadowingStats");
        }, statsRefreshInterval);
      }

      $scope.$on('$destroy', function () {
        if (cwQueryService.pollShadowingStats) {
          $interval.cancel(cwQueryService.pollShadowingStats);
          cwQueryService.pollShadowingStats = null;
        }
        angular.element(document).off('keydown', handleKeydown);
        angular.element(document).off('click', collapseInputEditor);
        angular.element(window).off('resize', expandInputEditor);
        nodesChangedUnsubscribe();
      });

      // get the list of buckets
      qc.updateBuckets();

      // load the AWS supported regions
      cwQueryService.getAwsSupportedRegions();

      //
      // let the chart window know about the current results (if any)
      //

      qc.result_subject.next(qc.lastResult);
    }

    // hide & show the datasets sidebar + the main navigation sidebar

    function containsValidStatements(input) {
      var statements = input.split(";");
      var statementCount = 0;
      for (var i = 0; i < statements.length; i++) {
        var statement = statements[i].trim();
        if (statement.length === 0) {
          continue;
        }
        if (!qc.isAllowedMultiStatement(statement)) {
          statementCount++;
        }
      }
      return statementCount >= 1;
    }

    function lastResultWarnings() {
      let warnings = qc.lastResult.warnings;
      if (_.isString(warnings)) {
        return warnings.replace(/\n/g, '<br>').replace(/ /g, '&nbsp;').replace(/'/g, '\\\'');
      }
      return warnings;
    }

    // since data sets can use links from other dataverses, we have a special structure to collect all the links used
    // by any dataset in a dataverse

  function getGlobalLinks() {
    return cwQueryService.global_links;
  }

  function getCatalogs() {
    return cwQueryService.catalogs;
  }

  function isGlobalLinks() {
    return cwQueryService.globalLinks;
  }

  function getLinksInDataverse(dataverseName) {
      return cwQueryService.dataverse_links[dataverseName];
    }

    // convenience function to get the Local link for a given dataverse
    function getLocalLink(dataverse) {
      return cwQueryService.dataverse_links[dataverse.DataverseName]
        .find(element => element.LinkName == "Local");
    }

    function getDatasetsInLink(dataverse,link = null) {
      var result = [];
      qc.shadows.forEach(function(shadow) {
        if (shadow?.DataverseName === dataverse?.DataverseName) {
          result.push(shadow);
        }
      });
      return result;
    }

    function getDatasetsInScope(database,scope,non_views = true, views = false) {
      var result = [];
      qc.shadows.forEach(function(shadow) {
        if (shadow?.DataverseName === scope?.DataverseName &&
            shadow?.DatabaseName === database?.DatabaseName) {
          if (views && shadow?.view || !views && !shadow?.view) {
            result.push(shadow);
          }
        }
      });
      return result;
    }

    function getDataverseInDatabase(database) {
      return qc.dataverses.filter(element => element.DatabaseName == database.DatabaseName);
    }

    // Function to filter dataverses based on the selected database
    function databaseNamesToScopeNames(databaseName) {
      return qc.dataverses
          .filter(dataverse => dataverse.DatabaseName === databaseName)
          .map(dataverse => dataverse.DataverseName);
    }

    function disconnectLink(link) {
      var queryText;
      if (link.dataverse) {
        queryText = "disconnect link " + link.dataverse.dataverseQueryName + ".`" + link.LinkName + "`";
      } else {
        queryText = "disconnect link `" + link.LinkName + "`";
      }
      link.IsActive = qc.datasetUnknownState;
      cwQueryService.executeQueryUtil(queryText, scopesSource, false, false)
        .then(function success() {qc.updateBuckets();},
          handleConnectionFailure);
    }

    function connectLink(link) {
      var queryText;
      if (link.dataverse) {
        queryText = "connect link " + link.dataverse.dataverseQueryName + ".`" + link.LinkName + "`";
      } else {
        queryText = "connect link `" + link.LinkName + "`";
      }
      link.IsActive = qc.datasetUnknownState;
      cwQueryService.executeQueryUtil(queryText, scopesSource, false, false)
        .then(function success() {qc.updateBuckets();},
          handleConnectionFailure);
    }

    function handleConnectionFailure(resp) {
      var errorStr = "Error connecting/disconnecting link. ";
      if (resp.status)
        errorStr += "Got status: " + resp.status + " from server.";
      if (resp.data)
        if (_.isString(resp.data))
          errorStr += "Error: " + resp.data;
        else if (resp.data.errors)
          errorStr += JSON.stringify(resp.data.errors);
        else
          errorStr += JSON.stringify(resp.data);

      cwQueryService.showErrorDialog(errorStr);
      qc.updateBuckets();
      console.log("Error connecting/disconnecting link: " + JSON.stringify(resp));
    }

    //
    // callbacks for creating new links and new datasets
    //

    function defaultLinkOptions() {
      return {
        link_name: "",
        link_type: "couchbase",
        dataverse: "",
        is_new: true,
        aws_regions: cwQueryService.awsRegions,
        couchbase_link: {
          hostname: "",
          encryption_type: "none",
          username: "",
          password: "",
          certificates: [""],
          client_certificate: "",
          client_key: "",
          client_key_passphrase: {
            type: "plain",
            password: "",
            url: "",
            timeout: 30000,
            https_opts: {
              verify_peer: true
              },
            http_headers: [{ name: "", value: ""}]
          },
          prevent_redirects: true
        },
        s3_link: {
          access_key_id: "",
          secret_access_key: "",
          session_token: "",
          instance_profile: false,
          role_arn: "",
          external_id: "",
          region: "",
          other_region: "",
          cross_region: false,
          disable_ssl_verify: false,
          endpoint: "",
          assumed_role_credentials: "instanceprofile",
          auth_type: "anonymous",
          path_style_addressing: false,
          override_checksum_behavior: false,
          checksum_behavior: "when_required",
          override_input_stream_type: false,
          input_stream_type: "classic",
          override_change_detection_mode: false,
          change_detection_mode: "none",
          certificates: "",  // PEM text, one certificate after another
        },
        azure_link: {
          account_name: "",
          account_key: "",
          shared_access_signature: "",
          managed_identity: false,
          client_id: "",
          tenant_id: "",
          client_secret: "",
          client_certificate: "",
          is_client_certificate_password: false,
          client_certificate_password: "",
          auth_type: "anonymous",
          endpoint: "",
          disable_ssl_verify: false
        },
        gcs_link: {
          auth_type: "anonymous",
          json_credentials: "",
          endpoint: "",
          disable_ssl_verify: false
        },
        kafka_link: {
          vendor: "CONFLUENT",
          bootstrap_servers: "",
          confluent_auth: "PLAIN",
          username: "",
          password: "",
          confluent_tls_enable: true,
          kafka_certificate: "",
          verify_hostname: false,
          schema_registry_enable: false,
          schema_registry_url: "",
          schema_registry_api_key: "",
          schema_registry_api_secret: ""
        },
        http_link: {
          endpoint: "",
          headers: "",
          has_hidden_headers: false,
          certificate: "",
          auth_type: "anonymous",
          username: "",
          password: "",
          bearer_token: "",
          oauth_token_uri: "",
          oauth_client_id: "",
          oauth_client_secret: "",
          oauth_allowed_scopes: ""
        }
      };
    }
    var linkDialogScope = $rootScope.$new(true);
    linkDialogScope.isDeveloperPreview = qc.isDeveloperPreview;
    linkDialogScope.s3EndpointIsIpLiteral = false;

    linkDialogScope.isIpLiteralEndpoint = function(endpoint) {
      if (!endpoint) return false;
      try {
        var url = new URL(endpoint);
        var host = url.hostname.replace(/^\[|\]$/g, '');
        return /^(\d{1,3}\.){3}\d{1,3}$/.test(host) || host.includes(':');
      } catch (e) {
        return false;
      }
    };

    // Only the object stores have something below the link to reach: the others are tested as a whole.
    function storeTestTarget(label) {
      return {label: label, path: 'Path (optional)', pathLabel: 'Path',
        write: 'Also test write access, by creating and removing one object',
        hint: 'Optional. Without a ' + label.toLowerCase() + ', the test shows only that the endpoint answers and' +
          ' accepts the credentials. Name one, and the path if access is limited to one, to test reading there.'};
    }
    // What a test of each type of link can be aimed at. A type that is not here is tested as a whole.
    var linkTestTargets = {
      s3: storeTestTarget('Bucket'), gcs: storeTestTarget('Bucket'),
      azureblob: storeTestTarget('Container'), azuredatalake: storeTestTarget('Container'),
      couchbase: {label: 'Bucket', path: 'scope.collection (optional)', pathLabel: 'Collection',
        // the remote cluster is asked what the link's user can see, to choose from
        lists: true, none: 'None: test the remote cluster alone', nonePath: 'The whole bucket',
        write: 'Also test write access. The remote cluster is only asked: nothing is written',
        hint: 'Optional. Without a bucket, the test shows only that the remote cluster answers and accepts the' +
          ' credentials. Name one, and a collection in it, to test that the link may stream it.'},
      // a request that proved write access would have to change something
      http: {label: 'URL', path: null, write: null,
        hint: 'Optional. The endpoint is tested unless another URL is named, which is sent a GET with the' +
          ' credentials of the link. For an Iceberg catalog, name its URI followed by /v1/config.'}
    };
    var linkTestCheckLabels = {connect: 'Connect', authenticate: 'Authenticate', token: 'Token',
      schemaRegistry: 'Schema registry', read: 'Read', write: 'Write', list: 'List', timeout: 'Time limit'};

    // counts the tests started and retired, so that an answer to a retired one can be told apart
    var linkTestGeneration = 0;
    // what the test that is running or shown was aimed at
    var linkTestAim = null;

    function resetLinkTest() {
      linkTestGeneration++;
      linkTestAim = null;
      // targets and paths are what the server listed to choose from; without them the names are typed
      // null rather than '': a picker shows its own "none" choice only for a model that is null
      linkDialogScope.linkTest = {target: null, path: null, write: false, running: false, result: null, error: null,
        targets: null, paths: null, inUse: null, from: null};
    }
    resetLinkTest();

    linkDialogScope.linkTestTarget = function() {
      return linkTestTargets[linkDialogScope.options && linkDialogScope.options.link_type];
    };

    linkDialogScope.linkTestTargetLabel = function() {
      var target = linkDialogScope.linkTestTarget();
      return target && target.label;
    };

    linkDialogScope.linkTestCheckLabel = function(name) {
      return linkTestCheckLabels[name] || name;
    };

    function currentLinkTestAim() {
      var test = linkDialogScope.linkTest;
      return JSON.stringify([test.target || '', test.path || '', !!test.write]);
    }

    // a result describes the form as it was when tested, so any edit retires it, and the test behind it
    function retireLinkTest() {
      linkTestGeneration++;
      linkTestAim = null;
      linkDialogScope.linkTest.running = false;
      linkDialogScope.linkTest.result = null;
      linkDialogScope.linkTest.error = null;
    }

    linkDialogScope.$watch('options', retireLinkTest, true);
    linkDialogScope.$watchGroup(['linkTest.target', 'linkTest.path', 'linkTest.write'], function() {
      // a test started in the same turn as the change that aimed it is not one to retire
      if (linkTestAim !== currentLinkTestAim()) {
        retireLinkTest();
      }
      // a place typed over is no longer the one taken from a collection
      var test = linkDialogScope.linkTest;
      if (test.from && ((test.target || '') !== test.from.target || (test.path || '') !== test.from.path)) {
        test.from = null;
      }
    });

    // Where the collections already on a link read from is offered to choose from, never tested unasked: the
    // test is of what its user names.
    linkDialogScope.$watch('linkTest.from', function(from, was) {
      var test = linkDialogScope.linkTest;
      if (from) {
        test.target = from.target;
        test.path = from.path || null;
      } else if (was && (test.target || '') === was.target && (test.path || '') === was.path) {
        // choosing none takes back the place that was filled in, but not one typed since
        test.target = null;
        test.path = null;
      }
    });

    linkDialogScope.linkTestInUseLabel = function(place) {
      var names = place.collections.slice(0, 2).join(', ');
      if (place.collections.length > 2) {
        names += ' and ' + (place.collections.length - 2) + ' more';
      }
      return names + ': ' + place.target + (place.path ? '/' + place.path : '');
    };

    // the collections to choose from are those of the bucket chosen
    linkDialogScope.$watch('linkTest.target', function(bucket, was) {
      var test = linkDialogScope.linkTest;
      if (bucket === was || !test.targets) {
        return;
      }
      test.path = null;
      test.paths = null;
      if (bucket) {
        cwQueryService.testLink(linkDialogScope.options, {target: bucket, list: true})
            .then(function success(resp) {
              if (linkDialogScope.linkTest === test && test.target === bucket) {
                // without a list, as for a user who may not see the collections, the name can still be typed
                test.paths = resp.data.targets || null;
              }
            }, function error() {});
      }
    });

    function runLinkTest(aim, listed) {
      retireLinkTest();
      var generation = linkTestGeneration;
      var test = linkDialogScope.linkTest;
      linkTestAim = currentLinkTestAim();
      test.running = true;
      cwQueryService.testLink(linkDialogScope.options, aim)
          .then(function success(resp) {
            if (listed) {
              test.targets = resp.data.targets || null;
            }
            // kept from one test to the next, or the choice made would vanish from under its picker
            if (resp.data.inUse && !test.inUse) {
              test.inUse = resp.data.inUse;
            }
            if (generation == linkTestGeneration) {
              test.running = false;
              test.result = resp.data;
            }
          }, function error(resp) {
            if (generation == linkTestGeneration) {
              test.running = false;
              test.error = errorRespToString(resp, "Could not test the link: ");
            }
          });
    }

    linkDialogScope.testLink = function() {
      var test = linkDialogScope.linkTest;
      // a path or a write test left over from another type of link means nothing to this one
      var target = linkDialogScope.linkTestTarget();
      runLinkTest(target && {target: test.target, path: target.path && test.path, write: target.write && test.write});
    };

    // The test has a dialog of its own: it asks the remote end what there is to aim at, which is not something
    // to do behind a form that is still being filled in.
    linkDialogScope.openLinkTest = function() {
      resetLinkTest();
      var target = linkDialogScope.linkTestTarget();
      if (target && target.lists) {
        // listing has to connect and authenticate first, so it is also the test of the link alone
        runLinkTest({list: true}, true);
      } else {
        linkDialogScope.testLink();
      }
      $uibModal.open({template: cwCbasLinkTestDialogTemplate, scope: linkDialogScope});
    };

    linkDialogScope.s3EndpointIsHttp = false;

    linkDialogScope.$watch('options.s3_link.endpoint', function(val) {
      linkDialogScope.s3EndpointIsIpLiteral = linkDialogScope.isIpLiteralEndpoint(val);
      if (linkDialogScope.s3EndpointIsIpLiteral) {
        linkDialogScope.options.s3_link.path_style_addressing = true;
      }
      linkDialogScope.s3EndpointIsHttp = val && val.toLowerCase().startsWith('http://');
    });

    // Certificates are only used to verify an https endpoint
    linkDialogScope.s3CertificatesApply = function() {
      return !linkDialogScope.s3EndpointIsHttp && !linkDialogScope.options.s3_link.disable_ssl_verify;
    };

    // No pattern while they do not apply, so text left in the disabled field cannot block Save
    linkDialogScope.s3CertificatesPattern = function() {
      return linkDialogScope.s3CertificatesApply() ? cwQueryService.PEM_CERTIFICATE : undefined;
    };

    linkDialogScope.azureEndpointIsHttp = false;
    linkDialogScope.$watch('options.azure_link.endpoint', function(val) {
      linkDialogScope.azureEndpointIsHttp = val && val.toLowerCase().startsWith('http://');
    });

    linkDialogScope.gcsEndpointIsHttp = false;
    linkDialogScope.$watch('options.gcs_link.endpoint', function(val) {
      linkDialogScope.gcsEndpointIsHttp = val && val.toLowerCase().startsWith('http://');
    });

    linkDialogScope.change_encryption = function() {
      if (!linkDialogScope.options.couchbase_link.demand_encryption)
        linkDialogScope.options.couchbase_link.encryption_type = "none";
      else
        linkDialogScope.options.couchbase_link.encryption_type = "half";
    }

    function createNewLink(dataverse = null) {

      linkDialogScope.options = defaultLinkOptions();
      if (dataverse) {
        linkDialogScope.create_dataverse = dataverse;
        linkDialogScope.options.dataverse = dataverse.dataverseDisplayName;
      }
      linkDialogScope.options.is_new = true;
      linkDialogScope.errors = []
      resetLinkTest();

      setCouchbaseLinkFunctions(linkDialogScope);

      // bring up the dialog
      linkDialogScope.modal = $uibModal.open({
        template: cwCbasLinkDialogTemplate,
        scope: linkDialogScope
      });
    }

    var createNewDatasetDialogScope = $rootScope.$new(true);

    function createNewDatabase() {
      createNewDatasetDialogScope.options = {
        databaseName: "",
        scopeName: "",
        is_new: true
      }
      createNewDatasetDialogScope.model = $uibModal
        .open({
          template: cwCbasDatabaseDialogTemplate,
          scope: createNewDatasetDialogScope
        }).result.then(function success(resp) {
          if (resp == "ok") {
            var queryText = "CREATE DATABASE `" + createNewDatasetDialogScope.options.databaseName + "`";
            cwQueryService.executeQueryUtil(queryText, scopesSource, false, false)
              .then(function success() {
                  if (createNewDatasetDialogScope.options.scopeName.length > 0) {
                    queryText = "CREATE SCOPE `" + createNewDatasetDialogScope.options.databaseName + "`.`" + createNewDatasetDialogScope.options.scopeName + "`";
                    cwQueryService.executeQueryUtil(queryText, scopesSource, false, false)
                      .then(function success() {
                          qc.updateBuckets();
                        },
                        function error(resp) {
                          var errorStr = "Error creating scope: " + (resp.data.errors ? JSON.stringify(resp.data.errors) : JSON.stringify(resp.data));
                          cwQueryService.showErrorDialog(errorStr);
                        });
                  } else {
                    qc.updateBuckets();
                  }
                },
                function error(resp) {
                  var errorStr = "Error creating database: " + (resp.data.errors ? JSON.stringify(resp.data.errors) : JSON.stringify(resp.data));
                  cwQueryService.showErrorDialog(errorStr);
                });
          }
        }
      );
    }


    var createNewScopeDialogScope = $rootScope.$new(true);

  function createNewScope(databaseName) {
      createNewScopeDialogScope.options = {
        databaseName: databaseName?.DatabaseName || (qc.databases[0]?.DatabaseName || ""),
        scopeName: "",
        is_new: true,
        databases: qc.databases.map(database => database.DatabaseName)
      }
      createNewScopeDialogScope.model = $uibModal
        .open({
          template: cwCbasScopeDialogTemplate,
          scope: createNewScopeDialogScope
        }).result.then(function success(resp) {
          if (resp == "ok") {
            var queryText = "CREATE SCOPE `" + createNewScopeDialogScope.options.databaseName + "`.`" + createNewScopeDialogScope.options.scopeName + "`";
            cwQueryService.executeQueryUtil(queryText, scopesSource, false, false)
              .then(function success() {
                  qc.updateBuckets();
                },
                function error(resp) {
                  var errorStr = "Error creating scope: " + (resp.data.errors ? JSON.stringify(resp.data.errors) : JSON.stringify(resp.data));
                  cwQueryService.showErrorDialog(errorStr);
                });
          }
        }
      );
    }

    var createNewCollectionDialogScope = $rootScope.$new(true);

function createNewCollection(database, dataverse) {
  // Pre-select database and scope if provided
  var defaultDatabaseName = database ? database.DatabaseName : (qc.databases[0]?.DatabaseName || "");
  var defaultScopeName = dataverse ? dataverse.DataverseName : "";
  
  // Initialize the options with default values
  createNewCollectionDialogScope.options = {
    databaseName: defaultDatabaseName,
    scopeName: defaultScopeName,
    collectionName: "",
    is_new: true,
    databases: qc.databases.map(database => database.DatabaseName),
    dataverses: databaseNamesToScopeNames(defaultDatabaseName),
    isAutoGenerated: true,
    fields: [{ name: "", type: "int" }], // Initial field
    storageFormat: "column",
  };

  // Watch for changes to `databaseName` and update `dataverses`
  createNewCollectionDialogScope.$watch(
    () => createNewCollectionDialogScope.options.databaseName,
    (newDatabaseName) => {
      const dataverses = databaseNamesToScopeNames(newDatabaseName);
      createNewCollectionDialogScope.options.dataverses = dataverses;
      if (!createNewCollectionDialogScope.options.scopeName ||
          !dataverses.includes(createNewCollectionDialogScope.options.scopeName)) {
        createNewCollectionDialogScope.options.scopeName = dataverses[0] || "";
      }
    }
  );

  // watch on the isAutoGenerated field and clear the fields if it is true
  createNewCollectionDialogScope.$watch(
    () => createNewCollectionDialogScope.options.isAutoGenerated,
    (isAutoGenerated) => {
      if (isAutoGenerated) {
        createNewCollectionDialogScope.options.fields = [{ name: "", type: "int" }];
      }
    }
  );

  // Function to add a new field
  createNewCollectionDialogScope.addField = function () {
    createNewCollectionDialogScope.options.fields.push({ name: "", type: "int" });
  };

  // Function to delete a field
  createNewCollectionDialogScope.deleteField = function (index) {
    createNewCollectionDialogScope.options.fields.splice(index, 1);
  };

  // Open the dialog
  createNewCollectionDialogScope.model = $uibModal
    .open({
      template: cwCbasCollectionDialogTemplate,
      scope: createNewCollectionDialogScope
    }).result.then(function success(resp) {
      if (resp === "ok") {
        const { databaseName, scopeName, collectionName, isAutoGenerated, fields, storageFormat } = createNewCollectionDialogScope.options;
        let queryText;
        if (isAutoGenerated) {
          queryText = `CREATE COLLECTION \`${databaseName}\`.\`${scopeName}\`.\`${collectionName}\` PRIMARY KEY (\`_auto_id\` : uuid) AUTOGENERATED`;
        } else {
          const primaryKeys = fields
              .map(field => `${field.name} : ${field.type}`)
              .join(", ");
          queryText = `CREATE COLLECTION \`${databaseName}\`.\`${scopeName}\`.\`${collectionName}\` PRIMARY KEY (${primaryKeys})`;
        }
        queryText += ` WITH {"storage-format": {"format": "${storageFormat}"}};`;

        cwQueryService.executeQueryUtil(queryText, scopesSource, false, false)
          .then(
            function success() {
              qc.updateBuckets();
            },
            function error(resp) {
              const errorStr = `Error creating collection: ${resp.data.errors ? JSON.stringify(resp.data.errors) : JSON.stringify(resp.data)}`;
              cwQueryService.showErrorDialog(errorStr);
            }
          );
      }
    });
}

    var createNewCatalogDialogScope = $rootScope.$new(true);

    function createNewCatalog() {
      createNewCatalogDialogScope.options = {
        catalog_name: "",
        catalog_source: "",
        catalog_link: "",
        catalog_params: {
          uri: "",
          warehouse: "",
          sigv4SigningRegion: "",
          // "glue" is valid for every source that shows this field, and both the Glue REST and the
          // S3 Tables endpoints are signed as "glue"; an empty model would match no option and Angular
          // would show a blank placeholder instead.
          sigv4SigningName: "glue",
          quotaProjectId: ""
        },
        other_sigv4_region: "",
        vendedCredentials: false,
        additionalParams: []
      };
      createNewCatalogDialogScope.errors = [];

      // Each source is reached through one type of link, and the server refuses any other, so offer only
      // links of that type; until a source is chosen there is nothing to offer.
      createNewCatalogDialogScope.getAvailableLinks = function() {
        var linkType = cwConstantsService.icebergCatalogSourceLinkTypes[
          createNewCatalogDialogScope.options.catalog_source];
        if (!linkType) {
          return [];
        }
        return (cwQueryService.global_links || [])
          .filter(link => (link.extLinkType || "").toUpperCase() === linkType)
          .map(link => link.LinkName);
      };

      createNewCatalogDialogScope.getRequiredLinkType = function() {
        return cwConstantsService.icebergCatalogSourceLinkTypes[
          createNewCatalogDialogScope.options.catalog_source] || "";
      };

      // Read through rather than copying: the list is fetched asynchronously and the service replaces the
      // array, so a copy taken when the dialog opened would stay empty.
      createNewCatalogDialogScope.getAwsRegions = function() {
        return cwQueryService.awsRegions || [];
      };

      // The signing region is almost always the region of the link the catalog is reached through, so
      // preselect it. Re-runs whenever the link changes; a hand-picked value survives until then.
      createNewCatalogDialogScope.$watch("options.catalog_link", function(linkName) {
        if (!linkName) {
          return;
        }
        var options = createNewCatalogDialogScope.options;
        var info = (cwQueryService.links || []).find(l => l.name === linkName);
        if (!info || !info.region) {
          // a region is required of every S3 link, so this is a non-S3 link (an HTTP one for Nessie, say).
          // Clear rather than keep: a region carried over from the previously selected link would sign with
          // the wrong one, and the field is not shown for the sources those links serve anyway.
          options.catalog_params.sigv4SigningRegion = "";
          options.other_sigv4_region = "";
          return;
        }
        if (createNewCatalogDialogScope.getAwsRegions().indexOf(info.region) >= 0) {
          options.catalog_params.sigv4SigningRegion = info.region;
          options.other_sigv4_region = "";
        } else {
          // not one of the listed regions -- keep it reachable through the "Other" escape hatch
          options.catalog_params.sigv4SigningRegion = "Other";
          options.other_sigv4_region = info.region;
        }
      });

      // Credential vending is part of the Iceberg REST protocol, so only the REST-backed sources can offer
      // it; the server rejects the property on any other source. Clearing the flag when the source changes
      // keeps a hidden checkbox from silently leaving vending on.
      createNewCatalogDialogScope.sourceCanVendCredentials = function() {
        return cwConstantsService.icebergVendingEnabled
          && cwConstantsService.vendedCredentialsCatalogSources
            .indexOf(createNewCatalogDialogScope.options.catalog_source) >= 0;
      };

      createNewCatalogDialogScope.$watch("options.catalog_source", function() {
        if (!createNewCatalogDialogScope.sourceCanVendCredentials()) {
          createNewCatalogDialogScope.options.vendedCredentials = false;
        }
        // Only S3_TABLES offers "s3tables"; carrying that choice to a source whose select has only
        // "glue" would leave the model matching no option, i.e. the blank placeholder again.
        createNewCatalogDialogScope.options.catalog_params.sigv4SigningName = "glue";
        // A link chosen for the previous source may be of the wrong type for this one; left selected, it
        // would be hidden from the list yet still sent.
        if (createNewCatalogDialogScope.getAvailableLinks()
              .indexOf(createNewCatalogDialogScope.options.catalog_link) < 0) {
          createNewCatalogDialogScope.options.catalog_link = "";
        }
      });

      createNewCatalogDialogScope.addAdditionalParam = function() {
        createNewCatalogDialogScope.options.additionalParams.push({ name: "", value: "" });
      };

      createNewCatalogDialogScope.deleteAdditionalParam = function(index) {
        createNewCatalogDialogScope.options.additionalParams.splice(index, 1);
      };

      createNewCatalogDialogScope.modal = $uibModal.open({
        template: cwCbasCatalogDialogTemplate,
        scope: createNewCatalogDialogScope
      });

      createNewCatalogDialogScope.submitCatalog = function() {
        cwQueryService.createCatalog(createNewCatalogDialogScope.options)
          .then(function success(resp) {
            createNewCatalogDialogScope.modal.close('ok');
            mnAlertsService.formatAndSetAlerts("Created Iceberg catalog " + createNewCatalogDialogScope.options.catalog_name, 'success', 2000);
            qc.updateBuckets();
          }, function error(resp) {
            createNewCatalogDialogScope.errors = [errorRespToString(resp, "Error creating catalog: ")];
            document.getElementsByClassName('panel-header')[0].scrollIntoView(true);
          });
      };
    }

    function createNewIcebergCollection(catalog) {
      const dialogScope = $rootScope.$new(true);

      function filterDataversesByDatabase(dataverses, databaseName) {
        return dataverses
          .filter(dv => dv.DatabaseName === databaseName)
          .map(dv => dv.DataverseName);
      }

      const initialDatabase = qc.databases[0]?.DatabaseName || "";

      dialogScope.options = {
        collection_name: "",
        targetDatabase: initialDatabase,
        targetScope: filterDataversesByDatabase(qc.dataverses, initialDatabase)[0] || "",
        selectedCatalog: catalog.CatalogName,
        selectedLink: "",
        namespace: "",
        namespaces: [],
        tableName: "",
        tables: [],
        decimal_to_double: false,
        timestamp_to_long: false,
        time_to_int: false,
        date_to_int: false,
        timezone: "",
        format: "parquet",
        timeTravelType: "",
        timeTravelValue: "",
        databases: qc.databases.map(db => db.DatabaseName),
        dataverses: filterDataversesByDatabase(qc.dataverses, initialDatabase),
        catalogs: cwQueryService.catalogs.map(c => c.CatalogName),
        // name -> whether that catalog vends, so the dialog can offer the option only where it applies
        vendingCatalogs: cwQueryService.catalogs.reduce((acc, c) => {
          acc[c.CatalogName] = !!c.VendedCredentials;
          return acc;
        }, {}),
        vendedCredentials: false
      };

      function fetchNamespaces(catalogName) {
        dialogScope.options.namespaces = [];
        dialogScope.options.namespace = "";
        dialogScope.options.tables = [];
        dialogScope.options.tableName = "";
        dialogScope.errors = [];
        if (!catalogName) { return; }
        cwQueryService.fetchIcebergNamespaces(catalogName)
          .then(function(resp) {
            if (dialogScope.options.selectedCatalog !== catalogName) { return; }
            dialogScope.options.namespaces = (resp.data || []).map(n => n.namespace);
          }, function(resp) {
            if (dialogScope.options.selectedCatalog !== catalogName) { return; }
            var errors = resp && resp.data && resp.data.errors;
            var msg = errors && errors.length && errors[0].msg;
            dialogScope.errors = [msg || "Failed to load namespaces for catalog: " + catalogName];
          });
      }

      function fetchTables(catalogName, namespace) {
        dialogScope.options.tables = [];
        dialogScope.options.tableName = "";
        dialogScope.errors = [];
        if (!catalogName || !namespace) { return; }
        cwQueryService.fetchIcebergTables(catalogName, namespace)
          .then(function(resp) {
            if (dialogScope.options.selectedCatalog !== catalogName
                || dialogScope.options.namespace !== namespace) { return; }
            dialogScope.options.tables = (resp.data || [])
              .map(t => t && t.table)
              .filter(Boolean)
              .map(table => table.split('.').pop());
          }, function(resp) {
            if (dialogScope.options.selectedCatalog !== catalogName
                || dialogScope.options.namespace !== namespace) { return; }
            var errors = resp && resp.data && resp.data.errors;
            var msg = errors && errors.length && errors[0].msg;
            dialogScope.errors = [msg || "Failed to load tables for namespace: " + namespace];
          });
      }

      dialogScope.getAllLinks = function() {
        const globalLinks = (cwQueryService.global_links || []).map(l => l.LinkName);
        const dataverseLinks = [];
        for (const dv in cwQueryService.dataverse_links) {
          (cwQueryService.dataverse_links[dv] || []).forEach(l => {
            if (!dataverseLinks.includes(l.LinkName)) { dataverseLinks.push(l.LinkName); }
          });
        }
        return [...new Set([...globalLinks, ...dataverseLinks])];
      };

      const unwatchDb = dialogScope.$watch(
        () => dialogScope.options.targetDatabase,
        (newDb) => {
          const dvs = filterDataversesByDatabase(qc.dataverses, newDb);
          dialogScope.options.dataverses = dvs;
          dialogScope.options.targetScope = dvs[0] || "";
        }
      );

      // Whether the *selected* catalog vends. The checkbox is only offered for such a catalog, so switching
      // to one that does not vend has to clear the choice -- otherwise a hidden checkbox would go on
      // suppressing the link, and the statement would be built without an AT the server then rejects.
      dialogScope.catalogVendsCredentials = function() {
        return cwConstantsService.icebergVendingEnabled
          && !!dialogScope.options.vendingCatalogs[dialogScope.options.selectedCatalog];
      };

      const unwatchCatalog = dialogScope.$watch(
        () => dialogScope.options.selectedCatalog,
        (newCatalog) => {
          if (!dialogScope.catalogVendsCredentials()) {
            dialogScope.options.vendedCredentials = false;
          }
          fetchNamespaces(newCatalog);
        }
      );

      const unwatchNamespace = dialogScope.$watch(
        () => dialogScope.options.namespace,
        (newNamespace) => fetchTables(dialogScope.options.selectedCatalog, newNamespace)
      );

      dialogScope.errors = [];
      fetchNamespaces(catalog.CatalogName);

      $uibModal.open({
        template: cwCbasIcebergCollectionDialogTemplate,
        scope: dialogScope
      }).result.then(function success() {
        const opts = dialogScope.options;
        const withOptions = {
          "table-format": "iceberg",
          namespace: opts.namespace,
          tableName: opts.tableName,
          format: opts.format,
          "decimal-to-double": opts.decimal_to_double,
          "timestamp-to-long": opts.timestamp_to_long,
          "time-to-int": opts.time_to_int,
          "date-to-int": opts.date_to_int
        };
        if (opts.timezone) {
          withOptions["timezone"] = opts.timezone;
        }
        if (opts.timeTravelType && opts.timeTravelValue) {
          withOptions[opts.timeTravelType] = opts.timeTravelValue;
        }
        const queryText =
          `CREATE EXTERNAL COLLECTION \`${opts.targetDatabase}\`.\`${opts.targetScope}\`.\`${opts.collection_name}\`` +
          ` ON \`${opts.selectedCatalog}\`` +
          // omitting AT is what tells the server to take the storage credentials from the catalog
          (opts.vendedCredentials ? `` : ` AT \`${opts.selectedLink}\``) +
          ` WITH ${JSON.stringify(withOptions)}`;

        cwQueryService.executeQueryUtil(queryText, scopesSource, false, false)
          .then(function success() {
            qc.updateBuckets();
          }, function error(resp) {
            cwQueryService.showErrorDialog(errorRespToString(resp, "Error creating Iceberg collection: "));
          });
      }, function error() {})
      .finally(function() {
        unwatchDb();
        unwatchCatalog();
        unwatchNamespace();
        dialogScope.$destroy();
      });
    }

    // make a user-visible error message based on the many possible ways that errors can exist in an HTTP response
    function errorRespToString(resp, initialMessage) {
      var errorStr = initialMessage || '';

      // handle 404
      if (resp.status == 404) {
        errorStr += '404 error accessing API ';
        if (resp.config && resp.config.url)
          errorStr += resp.config.url;
      }
      else if (resp && resp.data && _.isArray(resp.data.errors)) {
        if (resp.data.errors[0] && resp.data.errors[0].msg) {
          errorStr += resp.data.errors[0].msg;
        } else {
          errorStr += JSON.stringify(resp.data.errors);
        }
      }
      else if (resp && resp.data && _.isString(resp.data)) {
        errorStr += resp.data;
      }
      // resp.message might be a string
      else if (resp && resp.message && _.isString(resp.message)) {
        errorStr += resp.message;
      }
      // 500 means some kind of server error
      else if (resp.status == 500)
        errorStr += resp.statusText + " 500";
      // resp.data might be message string
      else
        errorStr += "unexpected error response " + resp.statusText + ' ' + resp.status;

      return(errorStr);
    }

    function editLink(link,dataverse) {
      //console.log("Edit Link");
      linkDialogScope.options = defaultLinkOptions();

      // get the info about the link
      var linkInfo = cwQueryService.getCachedLinkInfo(link.DVName, link.LinkName);
      if (linkInfo) {
        cwQueryService.convertAPIdataToDialogScope(linkInfo, linkDialogScope.options);
        linkDialogScope.options.is_new = false;
        linkDialogScope.options.dataverse = link.DVName;

        // s3
        linkDialogScope.options.s3_link.secret_access_key = ""; // is never stored
        linkDialogScope.options.s3_link.session_token = ""; // is never stored

        // couchbase
        linkDialogScope.options.couchbase_link.password = "";
        linkDialogScope.options.couchbase_link.client_key = "";
        if (linkDialogScope.options.couchbase_link.client_key_passphrase.password) {
           linkDialogScope.options.couchbase_link.client_key_passphrase.password = "";
        }

        // http
        linkDialogScope.options.http_link.password = "";
        linkDialogScope.options.http_link.bearer_token = "";
        linkDialogScope.options.http_link.oauth_client_secret = "";

        linkDialogScope.errors = []
        resetLinkTest();

        setCouchbaseLinkFunctions(linkDialogScope);

        // bring up the dialog
        linkDialogScope.modal = $uibModal.open({
          template: cwCbasLinkDialogTemplate,
          scope: linkDialogScope
        });
        linkDialogScope.modal.result.then(function success(resp) {
            if (resp == "drop") {
              cwQueryService.showConfirmationDialog("Confirm Drop Link",
                "Warning: this will drop the link: ",[link.LinkName])
                .then(function yes(resp) {
                  if (resp == "ok") {
                    // "DROP LINK `amazonlinkj`;"
                    const queryText = "DROP LINK `" + link.LinkName + "`";

        cwQueryService.executeQueryUtil(queryText, scopesSource, false, false)
          .then(
            function success() {
              qc.updateBuckets();
            },
            function error(resp) {
              const errorStr = `Error dropping link: ${resp.data.errors ? JSON.stringify(resp.data.errors) : JSON.stringify(resp.data)}`;
              cwQueryService.showErrorDialog(errorStr);
            }
          );
                  }
                }, function no() {return Promise.resolve("no")});
            }
          }, function error(resp) {
          });
      }

    }

    //
    // creating new datasets
    //

    var datasetDialogScope = $rootScope.$new(true);

    var dataset_options = {
      dataset_name: "",
      where: "",
      is_new: true,
      bucket_name: "",
      selected_bucket: "", // used for local datasets
      selected_scope: "",
      selected_collection: "",
      proxy: null, // proxy for remote cluster
      external_dataset: initializeExternalDataset(),
      kafka_dataset: initializeKafkaDataset(),
      storageFormat: "column",
      // KV buckets, scopes, and collections
      kv_buckets: [],
      kv_scopes: {},
      kv_collections: {},
      databases: {},
      dataverses: {},
      targetDatabase: null,
      targetScope: null
    };

    dataset_options.collectionMenuCallback = function(event) {
      if (event) {
        dataset_options.selected_bucket = event.bucket;
        dataset_options.selected_scope = event.scope;
        dataset_options.selected_collection = event.collection;
      }
    };

    dataset_options.toggle_header = function() {
      dataset_options.external_dataset.header = !dataset_options.external_dataset.header;
    }

    dataset_options.toggle_decimal_to_double = function() {
      dataset_options.external_dataset.decimal_to_double = !dataset_options.external_dataset.decimal_to_double;
    }

    dataset_options.toggle_parse_json_string = function() {
          dataset_options.external_dataset.parse_json_string = !dataset_options.external_dataset.parse_json_string;
        }

    dataset_options.toggle_avro_decimal_to_double = function() {
      dataset_options.external_dataset.decimal_to_double = !dataset_options.external_dataset.decimal_to_double;
    }

    dataset_options.toggle_avro_timestamp_to_long = function() {
      dataset_options.external_dataset.timestamp_to_long = !dataset_options.external_dataset.timestamp_to_long;
    }

    dataset_options.toggle_avro_time_to_long = function() {
      dataset_options.external_dataset.time_to_long = !dataset_options.external_dataset.time_to_long;
    }

    dataset_options.toggle_avro_date_to_int = function() {
      dataset_options.external_dataset.date_to_int = !dataset_options.external_dataset.date_to_int;
    }

    dataset_options.toggle_timestamp_to_long = function() {
      dataset_options.external_dataset.timestamp_to_long = !dataset_options.external_dataset.timestamp_to_long;
    }

    dataset_options.toggle_date_to_int = function() {
      dataset_options.external_dataset.date_to_int = !dataset_options.external_dataset.date_to_int;
    }

    // called when MapDialog first comes up, want latest list of buckets
    dataset_options.update_buckets = function() {
      qwCollectionsService.refreshBuckets().then(function success(metadata) {
        dataset_options.kv_buckets.length = 0;
        for (const bucketName of metadata.buckets) {
          dataset_options.kv_buckets.push({name: bucketName, expanded: false});
        }
      });
    };

    dataset_options.update_scopes_for_bucket = function(bucket) {
      qwCollectionsService.refreshScopesAndCollectionsForBucket(bucket)
        .then(function success(metadata) {
          dataset_options.kv_scopes[bucket] = [];
          metadata.scopes[bucket].forEach(scope_name =>
            dataset_options.kv_scopes[bucket].push({name: scope_name, expanded:false}));
          dataset_options.kv_collections[bucket] = metadata.collections[bucket];
        });
    };

    dataset_options.changeBucketExpanded = function(bucket) {
      bucket.expanded = !bucket.expanded;
      if (bucket.expanded) // get latest scopes for bucket, since user wants
        dataset_options.update_scopes_for_bucket(bucket.name);
    };

    dataset_options.changeScopeExpanded = function(scope) {
      scope.expanded = !scope.expanded;
    };

    // to handle selections, we have a map indexed by bucket, scope, & coll name
    dataset_options.collection_key = function(bucketName,scopeName,collectionName) {
      return(bucketName + '`' + scopeName + '`' + collectionName);
    };

    dataset_options.select_collection = function(bucketName,scopeName,collectionName) {
      // nothing to do if we're already selected
      if (dataset_options.already_selected(bucketName,scopeName,collectionName))
        return;

      var key = dataset_options.collection_key(bucketName,scopeName,collectionName);
      dataset_options.selected_collections[key] = !dataset_options.selected_collections[key];
    };

    dataset_options.selection_count = function() {
      var count = 0;
      for (const key in dataset_options.selected_collections)
        if (dataset_options.selected_collections[key])
          count++;
        return(count);
    };

    dataset_options.already_selected = function(bucketName,scopeName,collectionName) {
      var key = dataset_options.collection_key(bucketName,scopeName,collectionName);
      return(dataset_options.already_selected_collections[key]);
    };

    // need to get a map of currently mapped datasets
    function updateCurrentlySelectedCollections() {
      dataset_options.already_selected_collections = {};

      qc.shadows.forEach(function(shadow) {
        // internal datasets
        if (!shadow.external &&
        shadow.DataverseName.indexOf('/') > -1 &&
        shadow.LinkName == 'Local') {
          var bucket_scope = shadow.linkDataverseName.split('/');
          var key = dataset_options.collection_key(bucket_scope[0],bucket_scope[1],shadow.id);
          dataset_options.already_selected_collections[key] = true;
        }
      });

    }

    // the 'enable analytics' command allows creation of a 1:1 mapping between collections and
    // analytics collections. Bring up a dialog box and allow selection of many collections,
    // and for each use 'enable analytics'
    function mapCollections() {
      dataset_options.update_buckets();
      updateCurrentlySelectedCollections();
      datasetDialogScope.options = dataset_options;
      dataset_options.selected_collections = {};
      // bring up the dialog
      $uibModal.open({
        template: cwCbasMapCollectionsDialogTemplate,
        scope: datasetDialogScope
      }).result
        .then(function success(resp) {
          var beforeStatements = [];
          var statements = [];
          var afterStatements = [];
          var collections = [];
          var scopesToCreate = new Set();
          var linksToSuspendResume = new Set();
          for (const selection in dataset_options.selected_collections) {
            var details = selection.split('`');
            const localLinkName = "`" + details[0] + "`.`" + details[1] + "`.Local";
            const dataverseLinks = cwQueryService.dataverse_links[details[0] + "/" + details[1]];
            if (dataverseLinks) {
              // dataverse exists!
              const localLink = dataverseLinks.find(element => element.LinkName === "Local");
              if (!localLink) {
                // TODO(mblow): recreate Local link if we ever support dropping the Local link (MB-51263)
              } else if (localLink.IsActive) {
                // Local link exists & is connected- we need to disconnect & reconnect it around the mapping statements
                linksToSuspendResume.add(localLinkName);
              }
            } else {
              scopesToCreate.add("`" + details[0] + "`.`" + details[1] + "`");
              linksToSuspendResume.add(localLinkName);
            }
            statements.push("alter collection `" + details[0] + "`.`" +
              details[1] + '`.`' + details[2] + '` enable analytics;');
            collections.push(details[0] + '.' + details[1] + '.' + details[2]);
          }
          for (const scope of scopesToCreate) {
            beforeStatements.push("create analytics scope " + scope + " if not exists;");
          }
          if (linksToSuspendResume.size > 0) {
            beforeStatements.push("disconnect link " + Array.from(linksToSuspendResume).join() + ";");
            afterStatements.push("connect link " + Array.from(linksToSuspendResume).join() + ";");
          }
          statements = beforeStatements.concat(statements, afterStatements);
          collections = beforeStatements.concat(collections);
          executeStatementList(statements, collections);
        },
        function error(resp) {
          // they hit cancel, nothing to do
        });
    }
  // execute a list of statements
    function executeStatementList(queryList, collections, index = 0) {
      if (index >= queryList.length) { // all done
        setTimeout(qc.updateBuckets, 500);
        return;
      }
      cwQueryService.executeQueryUtil(queryList[index], mapCollectionsSource, false, false)
          .then(function success() {
                if (queryList[index].startsWith("alter collection") && collections && collections[index])
                  mnAlertsService.formatAndSetAlerts("Mapped collection " + collections[index],'success',2000);
                executeStatementList(queryList, collections, index + 1);
              },
              function error(resp) {
                if (queryList[index].startsWith("alter collection") && collections && collections[index])
                  cwQueryService.showErrorDialog(errorRespToString(resp, "Error mapping collection " + collections[index] + ": "));
                executeStatementList(queryList, collections, index + 1);
              });
    }

    function generateCreateKafkaCollectionStatement(dataset_options) {
      let dbName = dataset_options.targetDatabase;
      var dvName = dataset_options.targetScope;
      var statement = 'CREATE COLLECTION ' + wrapWithBackTick(dbName) + '.' + wrapWithBackTick(dvName) + '.' + wrapWithBackTick(dataset_options.dataset_name);

      statement += ' PRIMARY KEY (' + dataset_options.kafka_dataset.primary_key + ')';
      statement += ` WITH {"storage-format": {"format": "${dataset_options.storageFormat}"}}`;
      statement += ' ON ' + wrapWithBackTick(dataset_options.kafka_dataset.topic) + ' AT ' + wrapWithBackTick(dataset_options.link_name);

      // Build WITH clause for Kafka options
      var withOptions = [];
      withOptions.push(`"keySerializationType":"${dataset_options.kafka_dataset.key_serialization_type}"`);
      withOptions.push(`"valueSerializationType":"${dataset_options.kafka_dataset.value_serialization_type}"`);

      if (dataset_options.kafka_dataset.cdc_enabled) {
        withOptions.push(`"cdcEnabled": "true"`);
        withOptions.push(`"cdcDetails": { "cdcSource": "${dataset_options.kafka_dataset.cdc_source}", "cdcSourceConnector":"${dataset_options.kafka_dataset.cdc_source_connector}" }`);
      }
      if (dataset_options.kafka_dataset.dead_letter_queue) {
        withOptions.push(`"deadLetterQueue":"${dataset_options.kafka_dataset.dead_letter_queue}"`);
      }
      if (withOptions.length > 0) {
        statement += ` WITH { ${withOptions.join(', ')} }`;
      }
      if (dataset_options.where)
        statement += " WHERE " + dataset_options.where;
      return statement;
    }

    function wrapWithBackTick(str) {
      return '`' + str + '`';
    }

    // create a custom dataset on a given link
    function createNewDataset(link) {
      //console.log("Creating new dataset for: " + JSON.stringify(link));
      dataset_options.clusterBuckets =  qc.clusterBuckets;
      dataset_options.selected_bucket = '';
      dataset_options.where = null;
      dataset_options.external_dataset = initializeExternalDataset();
      dataset_options.kafka_dataset = initializeKafkaDataset();
      dataset_options.storageFormat = "column";
      // Function to filter dataverses based on the selected database
      function filterDataversesByDatabase(dataverse, databaseName) {
        return dataverse
            .filter(dataverse => dataverse.DatabaseName === databaseName)
            .map(dataverse => dataverse.DataverseName);
      }

      // Watch for changes to `databaseName` and update `dataverses`
      datasetDialogScope.$watch(
          () => datasetDialogScope.options.targetDatabase,
          (newDatabaseName) => {
            datasetDialogScope.options.dataverses = filterDataversesByDatabase(qc.dataverses, newDatabaseName);
            datasetDialogScope.options.targetScope = datasetDialogScope.options.dataverses[0] || ""; // Reset `scopeName` to the first available dataverse
          }
      );


      dataset_options.databases =  qc.databases.map(database => database.DatabaseName);
      dataset_options.targetDatabase = qc.databases[0]?.DatabaseName || "";
      dataset_options.dataverses =  filterDataversesByDatabase(qc.dataverses, qc.databases[0]?.DatabaseName || "");

      if (link?.LinkName == "Local") {
        dataset_options.proxy = null;
      }
      else if (!cwQueryService.globalLinks) {
        dataset_options.proxy = "../_p/cbas/api/v1/link/%5Ep/" + encodeURIComponent(link?.LinkName);
      }
      else {
        dataset_options.proxy = "../_p/cbas/api/v1/link/%5Ep/" + encodeURIComponent(link?.DVName) + "/" + encodeURIComponent(link?.LinkName);
      }
      dataset_options.is_new = true;
      dataset_options.dataset_name = "";
      dataset_options.link_name = link?.LinkName;
      dataset_options.link_details = cwQueryService.getCachedLinkInfo(link?.DVName,link?.LinkName);
      dataset_options.external_dataset.radio_null_value = "empty_string";
      datasetDialogScope.isDeveloperPreview = qc.isDeveloperPreview;
      datasetDialogScope.options = dataset_options;
      datasetDialogScope.isExternalCollection = cwConstantsService.isExternalCollection;
      datasetDialogScope.requireTypeDefinition = cwConstantsService.requireTypeDefinition;
      datasetDialogScope.isDeltaFormat = cwConstantsService.isDeltaFormat;
      datasetDialogScope.supportsDeltaFormat = cwConstantsService.supportsDeltaFormat;

      // bring up the dialog
      $uibModal.open({
        template: cwCbasDatasetDialogTemplate,
        scope: datasetDialogScope
      }).result
        .then(function success(resp) {
          let dbName = dataset_options.targetDatabase;
          var dvName = dataset_options.targetScope;
          var isExternalLink = dataset_options.link_details && cwConstantsService.isExternalCollection(dataset_options.link_details.type);
          var external = isExternalLink ? " EXTERNAL " : "";
          var queryText = "CREATE " + external + " DATASET `" + dbName + '`.`' + dvName + '`.`' + dataset_options.dataset_name + '`';

          // for external links, csv and tsv files should have an inline type def
          if (isExternalLink && dataset_options.external_dataset && cwConstantsService.requireTypeDefinition(dataset_options.external_dataset.format))
            queryText += '(' + dataset_options.external_dataset.inline_type_def + ') ';

          // remote Couchbase: WITH clause must precede ON per grammar (CBDatasetSpecification)
          if (!isExternalLink && dataset_options.link_details.type !== 'kafka')
            queryText += ' WITH {"storage-format": {"format": "' + dataset_options.storageFormat + '"}}';

          queryText += " ON `" + dataset_options.selected_bucket;

          // pre-7.0 remote clusters won't have scope and collection.
          if (!isExternalLink && dataset_options.selected_scope && dataset_options.selected_collection)
            queryText += "`.`" + dataset_options.selected_scope + "`.`" +  dataset_options.selected_collection;

          queryText += "` at `" + link.LinkName + "`";

          // no where for external datasets
          if (dataset_options.where && !isExternalLink)
            queryText += " WHERE " + dataset_options.where;

          // external dataset?
          if (isExternalLink) {
            if (dataset_options.external_dataset.path)
              queryText += ' USING "' + dataset_options.external_dataset.path + '"';
            // delta is a table format, so it is declared as "table-format" and never as "format";
            // the engine rejects any "format" other than parquet alongside it
            if (cwConstantsService.isDeltaFormat(dataset_options.external_dataset.format)) {
              queryText += ' WITH {"table-format": "' + dataset_options.external_dataset.format + '"';
              queryText += ', "decimal-to-double": ' + dataset_options.external_dataset.decimal_to_double;
              queryText += ', "timestamp-to-long": ' + dataset_options.external_dataset.timestamp_to_long;
              queryText += ', "date-to-int": ' + dataset_options.external_dataset.date_to_int;
              // an empty timezone is rejected, so it is only sent when the user supplied one.
              // include/exclude are omitted, delta enumerates its files from the delta log
              if (dataset_options.external_dataset.timezone)
                queryText += ', "timezone": "' + dataset_options.external_dataset.timezone + '"';
              queryText += " }";
            } else {
              queryText += ' WITH {"format": "' + dataset_options.external_dataset.format + '"';
              if (cwConstantsService.requireTypeDefinition(dataset_options.external_dataset.format)) {
                queryText += ', "header": ' + dataset_options.external_dataset.header;
                if (dataset_options.external_dataset.radio_null_value == 'empty_string') {
                  queryText += ', "null": ""';
                } else {
                  queryText += ', "null": "' + dataset_options.external_dataset.null_value + '"';
                }
              }

              // parquet related properties
              if (dataset_options.external_dataset.format == 'parquet') {
                queryText += ', "decimal-to-double": ' + dataset_options.external_dataset.decimal_to_double;
                queryText += ', "parse-json-string": ' + dataset_options.external_dataset.parse_json_string;
                queryText += ', "timezone": "' + dataset_options.external_dataset.timezone + '"';
              }

              // avro related properties
              if (dataset_options.external_dataset.format == 'avro') {
                queryText += ', "decimal-to-double": ' + dataset_options.external_dataset.decimal_to_double;
                queryText += ', "timestamp-to-long": ' + dataset_options.external_dataset.timestamp_to_long;
                queryText += ', "time-to-long": ' + dataset_options.external_dataset.time_to_long;
                queryText += ', "date-to-int": ' + dataset_options.external_dataset.date_to_int;
                queryText += ', "timezone": "' + dataset_options.external_dataset.timezone + '"';
              }

              if (dataset_options.external_dataset.include)
                queryText += ', "include": ' + dataset_options.external_dataset.include;

              if (dataset_options.external_dataset.exclude)
                queryText += ', "exclude": ' + dataset_options.external_dataset.exclude;

              queryText += " }";
            }
          }

          if (dataset_options.link_details.type === "kafka") {
            queryText = generateCreateKafkaCollectionStatement(dataset_options);
          }
          // console.log("Got create query: " + queryText);

          cwQueryService.executeQueryUtil(queryText, scopesSource, false, false)
            .then(function success() {
                qc.updateBuckets()
              },
              function error(resp) {
                //console.log("Got create dataset error: " + JSON.stringify(resp));
                var errorMsg;
                if (resp && resp.data && _.isArray(resp.data.errors) && resp.data.errors[0] && resp.data.errors[0].msg)
                  errorMsg = resp.data.errors[0].msg;
                else if (resp && resp.data && _.isArray(resp.data.errors))
                  errorMsg = JSON.stringify(resp.data.errors);
                else if (resp.data)
                  errorMsg = JSON.stringify(resp.data);
                var errorStr = "Error creating analytics collection: " + errorMsg;
                cwQueryService.showErrorDialog(errorStr);
              });

        }, function error(resp) {
        });
    }

    function dropDataset(link, dataset) {
      cwQueryService.showConfirmationDialog("Confirm Drop Collection",
        "Warning, this will drop the collection: ",[dataset.databaseDisplayName + "." + dataset.dataverseDisplayName + "." + dataset.id])
        .then(function yes(resp) {
          if (resp == "ok") {
            // DROP COLLECTION `Default`.`Default`.`coll1`;"
            var queryText = "DROP COLLECTION `" + dataset.DatabaseName + '`.`' + dataset.DataverseName + '`.`' + dataset.id + '`';

            cwQueryService.executeQueryUtil(queryText, scopesSource, false, false)
              .then(function success() {
                  qc.updateBuckets();
                },
                function error(resp) {
                  console.log("Got drop collection error: " + JSON.stringify(resp));
                  //var errorStr = "Error dropping collection: " + (resp.data.errors ? JSON.stringify(resp.data.errors) : JSON.stringify(resp.data));
                  cwQueryService.showErrorDialog(errorRespToString(resp,"Error dropping collection: "));
                });
          }
        }, function no() {return Promise.resolve("no")});
    }

    function dropCatalog(catalog) {
      cwQueryService.showConfirmationDialog("Confirm Drop Catalog",
        "Warning, this will drop the catalog: ",[catalog.CatalogName])
        .then(function yes(resp) {
          if (resp === "ok") {
            var queryText = "DROP CATALOG `" + catalog.CatalogName + "` IF EXISTS;";

            cwQueryService.executeQueryUtil(queryText, scopesSource, false, false)
              .then(function success() {
                  qc.updateBuckets();
                },
                function error(resp) {
                  console.log("Got drop catalog error: " + JSON.stringify(resp));
                  cwQueryService.showErrorDialog(errorRespToString(resp,"Error dropping catalog: "));
                });
          }
        }, function no() {return Promise.resolve("no")});
    }

    function dropView(dataverse, view) {
      cwQueryService.showConfirmationDialog("Confirm Drop View",
          "Warning, this will drop the view: ",[view.databaseDisplayName + "." + view.dataverseDisplayName + "." + view.id])
        .then(function yes(resp) {
          if (resp == "ok") {
            var queryText = "DROP VIEW `" + view.DatabaseName + '`.`' + view.DataverseName + '`.`' + view.id + '`';

            cwQueryService.executeQueryUtil(queryText, scopesSource, false, false)
              .then(function success() {
                  qc.updateBuckets();
                },
                function error(resp) {
                  console.log("Got drop view error: " + JSON.stringify(resp));
                  //var errorStr = "Error dropping collection: " + (resp.data.errors ? JSON.stringify(resp.data.errors) : JSON.stringify(resp.data));
                  cwQueryService.showErrorDialog(errorRespToString(resp,"Error dropping view: "));
                });
          }
        }, function no() {return Promise.resolve("no")});
    }

    function dropDatabase(database) {
      cwQueryService.showConfirmationDialog("Confirm Drop Database",
        "Warning, this will drop the database ",[database.databaseDisplayName])
        .then(function yes(resp) {
          if (resp == "ok") {
            var queryText = "DROP DATABASE `" + database.databaseDisplayName + "`";

            cwQueryService.executeQueryUtil(queryText, scopesSource, false, false)
              .then(function success() {
                  qc.updateBuckets();
                },
                function error(resp) {
                  //console.log("Got drop database error: " + JSON.stringify(resp));
                  var errorStr = "Error dropping database: " + (resp.data.errors ? JSON.stringify(resp.data.errors) : JSON.stringify(resp.data));
                  cwQueryService.showErrorDialog(errorStr);
                });
          }
        });
    }


    function dropScope(scope) {
      cwQueryService.showConfirmationDialog("Confirm Drop Scope",
        "Warning, this will drop the scope ",[scope.dataverseDisplayName])
        .then(function yes(resp) {
          if (resp == "ok") {
            var queryText = "DROP SCOPE `" + scope.DatabaseName + "`" +  ".`" + scope.DataverseName + "`";
            cwQueryService.executeQueryUtil(queryText, scopesSource, false, false)
              .then(function success() {
                  qc.updateBuckets();
                },
                function error(resp) {
                  //console.log("Got drop scope error: " + JSON.stringify(resp));
                  var errorStr = "Error dropping scope: " + (resp.data.errors ? JSON.stringify(resp.data.errors) : JSON.stringify(resp.data));
                  cwQueryService.showErrorDialog(errorStr);
                });
          }
        });
    }

    // Set of functions used for couchbase links dialog
    function setCouchbaseLinkFunctions(linkDialogScope) {
      linkDialogScope.addCertificate = function() {
        linkDialogScope.options.couchbase_link.certificates.push("");
      };

      linkDialogScope.removeCertificate = function(index) {
        if (linkDialogScope.options.couchbase_link.certificates.length == 1) {
          linkDialogScope.options.couchbase_link.certificates = [""];
        } else {
          linkDialogScope.options.couchbase_link.certificates.splice(index, 1);
        }
      };

      linkDialogScope.addHttpHeader = function() {
        linkDialogScope.options.couchbase_link.client_key_passphrase.http_headers.push({name: "", value: ""});
      };

      linkDialogScope.showHttpHeaderRemoveButton = function() {
        let firstHeader = linkDialogScope.options.couchbase_link.client_key_passphrase.http_headers[0];
        return linkDialogScope.options.couchbase_link.client_key_passphrase.http_headers.length > 1
            || (firstHeader.name != null && firstHeader.name != '')
            || (firstHeader.value != null && firstHeader.value != '');
      }

      linkDialogScope.removeHttpHeader = function(index) {
        if (linkDialogScope.options.couchbase_link.client_key_passphrase.http_headers.length == 1) {
          linkDialogScope.options.couchbase_link.client_key_passphrase.http_headers = [];
          linkDialogScope.addHttpHeader();
        } else {
          linkDialogScope.options.couchbase_link.client_key_passphrase.http_headers.splice(index, 1);
        }
      }

      linkDialogScope.showUsernameAndPasswordFields = function(encryptionType) {
        return ['none', 'half', 'full_password'].includes(encryptionType);
      }

      linkDialogScope.showClusterCertificateField = function(encryptionType) {
        return ['full_password', 'full_client_certificate', 'full_encrypted_client_certificate'].includes(encryptionType);
      }

      linkDialogScope.showClientCertificateField = function(encryptionType) {
        return ['full_client_certificate', 'full_encrypted_client_certificate'].includes(encryptionType);
      }

      linkDialogScope.clientKeyPlaceholderText = function (encryptionType) {
        if (encryptionType == 'full_encrypted_client_certificate') {
          return "Copy/paste the encrypted private key for the above client certificate into this field.";
        } else {
          return "Copy/paste the private key for the above client certificate into this field.";
        }
      }

      linkDialogScope.showPassphraseField = function(encryptionType) {
        return encryptionType == 'full_encrypted_client_certificate';
      }

      linkDialogScope.showPlainPassphraseFields = function(encryptionType, passphraseType) {
        return encryptionType == 'full_encrypted_client_certificate' && passphraseType == 'plain';
      }

      linkDialogScope.showRestPassphraseFields = function(encryptionType, passphraseType) {
        return encryptionType == 'full_encrypted_client_certificate' && passphraseType == 'rest';
      }

      linkDialogScope.submitLink = function() {
        if (linkDialogScope.options.is_new) {
          cwQueryService.createLink(linkDialogScope.options,linkDialogScope.create_dataverse)
              .then(function success(resp) {
                linkDialogScope.modal.close('ok')
                mnAlertsService.formatAndSetAlerts("Created " + linkDialogScope.options.link_type + " link "
                    + linkDialogScope.options.dataverse + '.' + linkDialogScope.options.link_name,'success',2000);
                qc.updateBuckets();
              }, function error(resp) {
                linkDialogScope.errors = [errorRespToString(resp,"Error creating link: ")];
                document.getElementsByClassName('panel-header')[0].scrollIntoView(true);
              });
          return;
        }
        cwQueryService.editLink(linkDialogScope.options)
            .then(function success(resp) {
              linkDialogScope.modal.close('ok')
              qc.updateBuckets();
            }, function error(resp) {
              linkDialogScope.errors = [errorRespToString(resp,"Error editing link: ")];
              document.getElementsByClassName('panel-header')[0].scrollIntoView(true);
            });
      }
    }

    function initializeKafkaDataset() {
      return {
        topic: "",
        primary_key: "",
        key_serialization_type: "JSON",
        value_serialization_type: "JSON",
        cdc_enabled: false,
        cdc_source: "MONGODB",
        cdc_source_connector: "DEBEZIUM",
        dead_letter_queue: ""
      };
    }

    function initializeExternalDataset() {
      return {
        path: "",
        format: "json",
        header: true,
        decimal_to_double: false,
        parse_json_string: true,
        timezone: "",
        timestamp_to_long: false,
        time_to_long: false,
        date_to_int: false,
        inline_type_def: "",
        null_value: "",
        include: "",
        exclude: ""
      };
    }
  } // end of CBasController function

  function forceReload(url) {
    if (window.location.href == url) {
      location.reload();
    }
  }

// Prevent the backspace key from navigating back. Thanks StackOverflow!
function handleKeydown(event) {
  var doPrevent = false;
  if (event.keyCode === 8) {
    var d = event.srcElement || event.target;
    if ((d.tagName.toUpperCase() === 'INPUT' &&
        (
          d.type.toUpperCase() === 'TEXT' ||
          d.type.toUpperCase() === 'PASSWORD' ||
          d.type.toUpperCase() === 'FILE' ||
          d.type.toUpperCase() === 'SEARCH' ||
          d.type.toUpperCase() === 'EMAIL' ||
          d.type.toUpperCase() === 'NUMBER' ||
          d.type.toUpperCase() === 'DATE')
      ) ||
      d.tagName.toUpperCase() === 'TEXTAREA') {
      doPrevent = d.readOnly || d.disabled;
    } else {
      doPrevent = true;
    }
  }

  if (doPrevent) {
    event.preventDefault();
  }
}
