/*
Copyright 2026-Present Couchbase, Inc.

Use of this software is governed by the Business Source License included in
the file licenses/BSL-Couchbase.txt.  As of the Change Date specified in that
file, in accordance with the Business Source License, use of this software will
be governed by the Apache License, Version 2.0, included in the file
licenses/APL2.txt.
*/

// The External Functions tab of the Settings section: the service options that
// govern the HTTP calls external functions make. They are read and written
// through the service's config API, which applies each of them without a
// restart.

import {errorText} from "./cw_rbac_service.js";

export default cwSettingsController;

const CONFIG_URL = "/_p/cbas/api/v1/config/service";
const ENABLED = "externalFunctionHttpEnabled";
const ALLOWED_URLS = "externalFunctionAllowedUrls";

// The options shown, by their REST names, in the order shown. The proxy options
// are not among them: they are set through the config API.
const SETTINGS = [
  {name: ENABLED, type: "checkbox", label: "Enable external HTTP functions",
   help: "On by default. While off, no external HTTP function can be created, and a query that calls one " +
         "fails; queries already running are not stopped."},
  {name: ALLOWED_URLS, type: "hosts", label: "Allowed URLs",
   help: "One per line: a host name or IP address, or *.domain for any host under that domain but not the " +
         "domain itself. Put http:// or https:// before it, a port after it, or a path after that, to allow " +
         "only that, such as https://api.example.com:8443/v1; otherwise any is allowed. A path allows the URLs " +
         "under it, by whole segments: /v1 allows /v1/users but not /v10. An IPv6 address needs brackets if a " +
         "port follows, such as [fd00::1]:8443. A URL with no port uses 443 for https and 80 for http. " +
         "With none listed, no external HTTP function can be created or called."},
  {name: "externalFunctionAllowPrivate", type: "checkbox", label: "Allow private and link-local addresses",
   help: "Lets external HTTP functions call private and link-local addresses, such as 10.0.0.0/8 or the cloud " +
         "metadata service at 169.254.169.254, which can hand out the host's credentials. It is judged on the " +
         "addresses an endpoint's host resolves to, so while this is off a host name that resolves to one is " +
         "refused, even if Allowed URLs lists it. Through a proxy, the proxy resolves names, so only a host " +
         "written as an address is judged. Leave it off unless an endpoint is on a private network."},
  {name: "externalFunctionAllowLoopback", type: "checkbox", label: "Allow loopback addresses",
   help: "Lets external HTTP functions call a loopback address, such as 127.0.0.1 or ::1, which reaches every " +
         "service listening on the node the call runs on, Couchbase Server's own included, some of which " +
         "listen nowhere else. It is judged on the addresses an endpoint's host resolves to, so a name such as " +
         "localhost counts too. Through a proxy, a host written as a loopback address is always refused, as " +
         "the proxy would reach its own. Leave it off unless an endpoint runs on the analytics nodes themselves."},
  {name: "externalFunctionHttpTimeout", type: "number", label: "Default Timeout (seconds)",
   help: "How long a call waits for its endpoint when its function sets no timeout of its own; " +
         "a value above the Maximum Timeout gets that instead."},
  {name: "externalFunctionHttpMaxTimeout", type: "number", label: "Maximum Timeout (seconds)",
   help: "The longest a call may wait for its endpoint. A function that sets a longer timeout gets this one."},
  {name: "externalFunctionHttpMaxRequestSize", type: "size", label: "Maximum Request Size",
   help: "The largest request a call may send, counting its URL, headers and body; a larger one fails the call. " +
         "In bytes, or with a unit, such as 1MiB."},
  {name: "externalFunctionHttpMaxResponseSize", type: "size", label: "Maximum Response Size",
   help: "The largest response body a call accepts, after decompression; a larger one fails the call. " +
         "In bytes, or with a unit, such as 32MiB."},
  {name: "externalFunctionHttpRateLimit", type: "number", label: "Rate Limit (requests per second per node)",
   help: "One limit for all external HTTP functions, not one per function or per link, retries included. " +
         "The cluster's limit is this times its analytics nodes, and an idle node may send a second's worth " +
         "at once. A call over the limit waits, without using up its timeout. 0 for no limit."},
  {name: "externalFunctionHttpMaxRetries", type: "number", label: "Maximum Retries of a Throttled Request",
   help: "How many times a request is sent again when its endpoint answers 429 Too Many Requests, " +
         "or 503 Service Unavailable to a GET."},
  {name: "externalFunctionHttpRetryDelay", type: "number", label: "First Retry Delay (milliseconds)",
   help: "How long to wait, at least, before the first retry when the endpoint sends no Retry-After; up to " +
         "half as long again is added at random. It doubles with each retry after that."}
];

cwSettingsController.$inject = ["$http"];

function cwSettingsController($http) {
  var functionsCtl = this;
  var loaded = {};

  functionsCtl.settings = SETTINGS;
  functionsCtl.values = null;
  functionsCtl.error = null;
  functionsCtl.unsupported = false;

  functionsCtl.hasChanges = hasChanges;
  functionsCtl.isDisabled = isDisabled;
  functionsCtl.save = save;

  load();

  function load() {
    return $http.get(CONFIG_URL).then(function (resp) {
      // Until a rolling upgrade completes, even a 3.1 node runs the older release's service, which
      // has none of these options and refuses them; offering the form then would only fail on save.
      functionsCtl.unsupported = !resp.data || !(ENABLED in resp.data);
      if (functionsCtl.unsupported) {
        functionsCtl.values = null;
        return;
      }
      SETTINGS.forEach(function (setting) {
        var value = resp.data[setting.name];
        // a size loads as a number but its text box gives back a string, so a
        // size typed back unchanged would otherwise count as a change
        loaded[setting.name] = setting.type === "size" && value != null ? String(value) : value;
      });
      loaded[ALLOWED_URLS] = (loaded[ALLOWED_URLS] || []).filter(Boolean).join("\n");
      functionsCtl.values = Object.assign({}, loaded);
    }, fail);
  }

  // Only what was changed is sent: a saved option is stored for good, which
  // would pin today's default and undo another admin's change made since load.
  function changes() {
    var body = {};
    SETTINGS.forEach(function (setting) {
      if (functionsCtl.values[setting.name] !== loaded[setting.name]) {
        body[setting.name] = functionsCtl.values[setting.name];
      }
    });
    if (ALLOWED_URLS in body) {
      // a list on the server, and a save replaces it whole
      body[ALLOWED_URLS] = String(body[ALLOWED_URLS]).split(/[\s,]+/).filter(Boolean);
    }
    return body;
  }

  function hasChanges() {
    return Object.keys(changes()).length > 0;
  }

  // what the service has stored, not the box as it stands unsaved
  function isDisabled() {
    return functionsCtl.values !== null && !loaded[ENABLED];
  }

  function save() {
    functionsCtl.error = null;
    return $http.put(CONFIG_URL, changes(), {mnHttp: {isNotForm: true}}).then(load, fail);
  }

  function fail(resp) {
    functionsCtl.error = errorText(resp.data && resp.data.errors || resp.data || resp.statusText);
  }
}
