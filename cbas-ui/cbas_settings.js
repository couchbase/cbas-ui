/*
Copyright 2026-Present Couchbase, Inc.

Use of this software is governed by the Business Source License included in
the file licenses/BSL-Couchbase.txt.  As of the Change Date specified in that
file, in accordance with the Business Source License, use of this software will
be governed by the Apache License, Version 2.0, included in the file
licenses/APL2.txt.
*/

// The External Functions tab of the Settings section, lazily loaded when that
// tab is first opened. Like Service RBAC, it owes nothing to the workbench.

import angular from "angular";

import uiRouter from "@uirouter/angularjs";
import uiBootstrap from "angular-ui-bootstrap";

import cwSettingsController from "./cw_settings_controller.js";

import cbasSettingsTemplate from "./cbas_settings.html";

export default "cwCbasSettings";

// ui.bootstrap for the tooltips: this tab can be the first page opened
angular.module("cwCbasSettings", [uiRouter, uiBootstrap])
  .config(["$stateProvider", function ($stateProvider) {
    $stateProvider
      .state("app.admin.settings.externalFunctions", {
        url: "/externalFunctions",
        controller: "cwSettingsController as functionsCtl",
        template: cbasSettingsTemplate,
        // the service's config API answers only to those who may manage it
        data: {permissions: "cluster.analytics.manage"}
      });
  }])
  .controller("cwSettingsController", cwSettingsController);
