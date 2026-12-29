/*
Copyright 2019-Present Couchbase, Inc.

Use of this software is governed by the Business Source License included in
the file licenses/BSL-Couchbase.txt.  As of the Change Date specified in that
file, in accordance with the Business Source License, use of this software will
be governed by the Apache License, Version 2.0, included in the file
licenses/APL2.txt.
*/

import {is} from 'ramda';
import mnStatsDesc from "mn_admin/mn_statistics_description";
import cwPlanDetailsDialogTemplate from "./cw_plan_details_dialog.html";
import cwRequestDetailsDialogTemplate from "./cw_request_details_dialog.html";

export default cwCbasMonitorController;
cwCbasMonitorController.$inject = ["$scope", "$timeout", "$uibModal", "cwQueryService", "validateCbasService", "mnStatisticsNewService", "mnPermissions", "mnPoolDefault"];
function cwCbasMonitorController ($scope, $timeout, $uibModal, cwQueryService, validateCbasService, mnStatisticsNewService, mnPermissions, mnPoolDefault) {
  var qmc = this;

  //
  // Do we have a REST API to work with?
  //

  qmc.validated = validateCbasService;

  // should we show active or completed

  qmc.selectTab = cwQueryService.selectMonitoringTab;
  qmc.isSelected = cwQueryService.isMonitoringSelected;
  qmc.cancelQueryById = cancelQueryById;
  qmc.getCancelLabel = getCancelLabel;
  qmc.cancelledQueries = {}; // keep track of user-cancelled queries

  // requests details
  qmc.showRequestDetails = showRequestDetails;
  qmc.showPlan = showPlan;
  qmc.hasPlan = hasPlan;

  // keep track of results from the server
  //

  qmc.monitoring = cwQueryService.monitoring;
  qmc.queryMonitorStatsPoller = mnStatisticsNewService.createStatsPoller($scope);
  qmc.stats = {};
  qmc.updatedTime = updatedTime;
  qmc.toggle_update = toggle_update;
  qmc.get_toggle_label = get_toggle_label;
  qmc.get_update_flag = function() {return(cwQueryService.getMonitoringAutoUpdate());}
  qmc.options = cwQueryService.getMonitoringOptions;

  qmc.getLatestStat = getLatestStat70;

  qmc.getAverageStat = getAverageStat70;

  //
  // sorting for each of the two result tables
  //

  qmc.update_active_sort = function(field) {
    if (qmc.options().active_sort_by == field)
      qmc.options().active_sort_reverse = !qmc.active_sort_reverse;
    else
      qmc.options().active_sort_by = field;
  };
  qmc.show_up_caret_active = function(field) {
    return(qmc.options().active_sort_by == field && qmc.options().active_sort_reverse);
  };
  qmc.show_down_caret_active = function(field) {
    return(qmc.options().active_sort_by == field && !qmc.options().active_sort_reverse);
  };

  qmc.update_completed_sort = function(field) {
    if (qmc.options().completed_sort_by == field)
      qmc.options().completed_sort_reverse = !qmc.options().completed_sort_reverse;
    else
      qmc.options().completed_sort_by = field;
  };
  qmc.show_up_caret_completed = function(field) {
    return(qmc.options().completed_sort_by == field && qmc.options().completed_sort_reverse);
  };
  qmc.show_down_caret_completed = function(field) {
    return(qmc.options().completed_sort_by == field && !qmc.options().completed_sort_reverse);
  };

  qmc.update_open_sort = function(field) {
    if (qmc.options().open_sort_by == field)
      qmc.options().open_sort_reverse = !qmc.options().open_sort_reverse;
    else
      qmc.options().open_sort_by = field;
  };
  qmc.show_up_caret_open = function(field) {
    return(qmc.options().open_sort_by == field && qmc.options().open_sort_reverse);
  };
  qmc.show_down_caret_open = function(field) {
    return(qmc.options().open_sort_by == field && !qmc.options().open_sort_reverse);
  };

  //
  // cancel a running query
  //

  function cancelQueryById(requestId) {
    // remember that the query was cancelled
    qmc.cancelledQueries[requestId] = true;
    // do the cancel
    cwQueryService.cancelQueryById(requestId)
      .then(function success() {/*delete qmc.cancelledQueries[requestId];*/},function error() {delete qmc.cancelledQueries[requestId];}); // e.g. 404: not the caller's query
  }

  //
  // show request details dialog
  //

  function showRequestDetails(request) {
    var dialogScope = $scope.$new(true);
    // plans belong to the plan dialog, not to this one
    var filteredRequest = {};
    Object.keys(request).forEach(function(key) {
      if (key !== '$$hashKey' && key !== 'plan') {
        filteredRequest[key] = request[key];
      }
    });
    if (Array.isArray(filteredRequest.jobs)) {
      filteredRequest.jobs = filteredRequest.jobs.map(function(job) {
        var filteredJob = {};
        Object.keys(job).forEach(function(key) {
          if (key !== 'plan') {
            filteredJob[key] = job[key];
          }
        });
        return filteredJob;
      });
    }

    dialogScope.requestJson = JSON.stringify(filteredRequest, null, 2);

    $uibModal.open({
      template: cwRequestDetailsDialogTemplate,
      scope: dialogScope,
      size: 'lg'
    });
  }

  //
  // show plan dialog
  //

  // cheap enough for a digest: the plans themselves are only formatted when the dialog opens
  function hasPlan(request) {
    return !!request.plan || (Array.isArray(request.jobs) && request.jobs.some(function (job) {
      return !!job.plan;
    }));
  }

  // one plan per job that reported one
  function requestPlans(request) {
    var jobs = Array.isArray(request.jobs) ? request.jobs : [];
    var plans = jobs.filter(function (job) {
      return !!job.plan;
    }).map(function (job) {
      return formatPlan(job.plan);
    });
    // the request's own plan, where none of its jobs reported one, and for a server that reports
    // the plan of a single-job request flat alone
    if (plans.length === 0 && request.plan)
      plans.push(formatPlan(request.plan));
    return plans;
  }

  function formatPlan(plan) {
    if (typeof plan !== 'string')
      return JSON.stringify(plan, null, 2);
    try {
      return JSON.stringify(JSON.parse(plan), null, 2);
    } catch (e) {
      return plan;
    }
  }

  function showPlan(request) {
    var dialogScope = $scope.$new(true);
    dialogScope.plans = requestPlans(request);

    $uibModal.open({
      template: cwPlanDetailsDialogTemplate,
      scope: dialogScope,
      size: 'lg'
    });
  }

  //
  // get a label for cancel, which changes when the user hits "cancel"
  //

  function getCancelLabel(requestId) {
    if (qmc.cancelledQueries[requestId])
      return("cancelling...");
    else
      return("Cancel");
  }

  //
  // when was the data last updated?
  //

  function updatedTime() {
    var result;
    switch (cwQueryService.getMonitoringSelectedTab()) {
    case 1: result = qmc.monitoring.active_updated; break
    case 2: result = qmc.monitoring.completed_updated; break;
    case 3: result = qmc.monitoring.open_updated; break;
    }

    if (is(Date, result)) {
      var minutes = result.getMinutes() > 9 ? result.getMinutes() : "0" + result.getMinutes();
      var seconds = result.getSeconds() > 9 ? result.getSeconds() : "0" + result.getSeconds();
      var dateStr = result.toString();
      var zone = dateStr.substring(dateStr.length-4,dateStr.length-1);
      result = " " + result.getHours() + ":" + minutes + ":" + seconds + " " + zone;
    }

    return result;
  }

  let statsNames = [
      '@cbas.cbas_disk_used_bytes',      // disk used in bytes
      '@cbas.cbas_gc_count',             // gc/second (i.e., rate)
      '@cbas.cbas_gc_time',              // ms/sec spent in gc
      '@cbas.cbas_heap_used',            // heap size in bytes
      '@cbas.cbas_system_load_average',  //
      '@cbas.cbas_thread_count'         //
  ];

  statsNames =
    mnPoolDefault.export.compat.atLeast70 ? statsNames.map(mnStatsDesc.mapping65) : statsNames;

  qmc.statsConfig = {
    bucket: mnPermissions.export.bucketNames['.stats!read'] &&
      mnPermissions.export.bucketNames['.stats!read'][0],
    node: "all",
    zoom: 5000,
    step: 1,
    stats: statsNames
  };

  //
  // get the latest stat from the server
  //

  function getLatestStat70(name) {
    var s = $scope.mnUIStats;
    name = mnStatsDesc.mapping65(name);
    if (s && s.stats && s.stats[name] && s.stats[name].aggregate) {
      return(s.stats[name].aggregate.values.slice(-1)[0][1]);
    }
    else
      return null;
  }

  //
  // get the average stat from the server
  //

  function getAverageStat70(name) {
    var s = $scope.mnUIStats;
    name = mnStatsDesc.mapping65(name);
    if (s && s.stats && s.stats[name] && s.stats[name].aggregate) {
      let sum = s.stats[name].aggregate.values.reduce((sum, n) => sum + (Number(n[1]) || 0), 0);
      return sum / s.stats[name].aggregate.values.length;
    }
    else
      return null;
  }

  //
  // call the activate method for initialization
  //

  activate();

  //
  //
  //

  function activate() {
    // get initial data for each panel
    if (qmc.monitoring.active_updated == "never")
      cwQueryService.updateQueryMonitoring(1);
    if (qmc.monitoring.completed_updated == "never")
      cwQueryService.updateQueryMonitoring(2);
    if (qmc.monitoring.open_updated == "never")
      cwQueryService.updateQueryMonitoring(3);

    // start auto-updating if necessary

    if (cwQueryService.getMonitoringAutoUpdate())
      update();

    // subscribe to stats
    qmc.statsPoller = qmc.queryMonitorStatsPoller.subscribeUIStatsPoller(qmc.statsConfig,$scope);
  }

  function toggle_update() {
    if (cwQueryService.getMonitoringAutoUpdate()) {
      if (qmc.timer) { // stop any timers
        $timeout.cancel(qmc.timer);
        qmc.timer = null;
      }
      cwQueryService.setMonitoringAutoUpdate(false);
    }
    else {
      cwQueryService.setMonitoringAutoUpdate(true);
      update();
    }
  }

  function get_toggle_label() {
    if (cwQueryService.getMonitoringAutoUpdate())
      return("pause");
    else
      return("resume");
  }

  //
  // function to update the current data at regular intervals
  //
  function update() {
    // update the currently selected tab
    cwQueryService.updateQueryMonitoring(cwQueryService.getMonitoringSelectedTab());

    // do it again in 5 seconds
    if (cwQueryService.getMonitoringAutoUpdate()) {
      qmc.timer = $timeout(update,5000);
    }

  }

  // when the controller is destroyed, stop the updates
  $scope.$on('$destroy',function(){
    if (qmc.timer) {
      $timeout.cancel(qmc.timer);
      qmc.timer = null;
    }
  });


  //
  // all done, return the controller
  //

  return qmc;
}
