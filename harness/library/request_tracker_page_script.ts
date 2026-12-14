// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

export const TRACKER_SCRIPT = `(function () {
  if (window.__loadTracker) return "already";
  var tk = window.__loadTracker = { doc: String(Math.round(performance.timeOrigin)), buf: [], seq: 0, open: {}, ports: [], known: {} };
  function flush() {
    var f = window.__trackNote;
    if (typeof f !== "function") return;
    while (tk.buf.length) { var r = tk.buf.shift(); try { f(r); } catch (e) { tk.buf.unshift(r); return; } }
  }
  function emit(rec) { rec.doc = tk.doc; rec.t = Date.now(); tk.buf.push(rec); flush(); }
  setInterval(flush, 100);
  emit({ ev: "doc" });

  function nid() { return "c" + (++tk.seq); }

  function wrapProto(registry) {
    var controller = registry && typeof registry.get === "function" ? registry.get(1) : null;
    var client = controller && controller.client;
    if (!client) return;
    var proto = Object.getPrototypeOf(client);
    if (proto.__loadTracked) return;
    proto.__loadTracked = true;
    var fetchJson = proto.fetchJson;
    proto.fetchJson = function (path, opts) {
      var id = nid();
      emit({ ev: "sent", id: id, kind: "fetch", via: "client", sender: "pane " + this.paneId, method: (opts && opts.method) || "GET", path: String(path) });
      var result = fetchJson.call(this, path, opts);
      result.then(
        function (r) { emit({ ev: "settled", id: id, how: r && r.ok ? "ok" : (r ? r.failureClass + ":" + r.status : "?") }); },
        function () { emit({ ev: "settled", id: id, how: "rejected" }); });
      return result;
    };
    function wrapStream(name, pathOf) {
      var original = proto[name];
      proto[name] = function (key, since, handlers) {
        var id = nid();
        emit({ ev: "sent", id: id, kind: "stream", via: "client", sender: "pane " + this.paneId, method: "GET", path: pathOf(key, since) });
        var forward = {
          onEnvelope: function (env) { return handlers.onEnvelope(env); },
          onOpen: function () { emit({ ev: "answered", id: id }); if (handlers.onOpen) handlers.onOpen(); },
          onClose: function () { emit({ ev: "ended", id: id, how: "close" }); if (handlers.onClose) handlers.onClose(); },
          onError: function (e) { emit({ ev: "ended", id: id, how: "error" }); if (handlers.onError) handlers.onError(e); }
        };
        var unsubscribe = original.call(this, key, since, forward);
        return function () { emit({ ev: "ended", id: id, how: "unsubscribed" }); return unsubscribe(); };
      };
    }
    wrapStream("streamRecord", function (session, since) { return "/api/session/" + encodeURIComponent(session) + "/events?since_seq=" + since; });
    wrapStream("streamRecordByPath", function (root, since) { return "/api/records/by-path/events?path=" + encodeURIComponent(root) + "&since_seq=" + since; });
    emit({ ev: "wrapped" });
  }
  if (window.__vm) wrapProto(window.__vm);
  else {
    var held;
    Object.defineProperty(window, "__vm", {
      configurable: true, enumerable: true,
      get: function () { return held; },
      set: function (value) {
        Object.defineProperty(window, "__vm", { value: value, writable: true, configurable: true, enumerable: true });
        try { wrapProto(value); } catch (e) { /* the gate reports an unwrapped boundary */ }
      }
    });
  }

  function hookQueue(observer) {
    if (!observer || observer.__loadTracked) return;
    observer.__loadTracked = true;
    var queued = observer.queued, dequeued = observer.dequeued;
    observer.queued = function (id, op, method, path) {
      tk.known[id] = 1;
      emit({ ev: "sent", id: id, kind: op === "events" ? "stream" : "fetch", via: "window-link", sender: "window", method: method, path: path, queued: true });
      return queued.apply(this, arguments);
    };
    observer.dequeued = function (id, how) {
      if (how === "sent") emit({ ev: "left", id: id });
      else emit({ ev: "ended", id: id, how: how });
      return dequeued.apply(this, arguments);
    };
    emit({ ev: "hooked" });
  }
  if (window.__windowLinkObserver) hookQueue(window.__windowLinkObserver);
  else {
    Object.defineProperty(window, "__windowLinkObserver", {
      configurable: true, enumerable: true,
      get: function () { return undefined; },
      set: function (value) {
        Object.defineProperty(window, "__windowLinkObserver", { value: value, writable: true, configurable: true, enumerable: true });
        try { hookQueue(value); } catch (e) { /* the gate reports an unhooked queue */ }
      }
    });
  }

  var LINK_ID = /^[we]\\d+$/;
  function incoming(m) {
    if (!m || typeof m.id !== "string" || !LINK_ID.test(m.id)) return;
    if (m.ev === "response") { delete tk.open[m.id]; emit({ ev: "settled", id: m.id, how: "status " + m.status }); }
    else if (m.ev === "failed") { delete tk.open[m.id]; emit({ ev: "settled", id: m.id, how: "failed:" + String(m.failure) }); }
    else if (m.ev === "open") emit({ ev: "answered", id: m.id });
    else if (m.ev === "ended") { delete tk.open[m.id]; emit({ ev: "ended", id: m.id, how: typeof m.timedOut === "number" ? "timeout" : (m.fatal === true ? "fatal" : "cut") }); }
  }
  function attach(port) {
    if (tk.ports.indexOf(port) >= 0) return;
    tk.ports.push(port);
    port.addEventListener("message", function (ev) { try { incoming(ev.data); } catch (e) { /* observing only */ } });
    port.addEventListener("close", function () {
      Object.keys(tk.open).forEach(function (id) { delete tk.open[id]; emit({ ev: "ended", id: id, how: "port closed" }); });
    });
  }
  function outgoing(port, m) {
    attach(port);
    // A request the queue held was reported at the call; the message that goes out when the port arrives is the same request.
    if (m.op === "fetch") { tk.open[m.id] = 1; if (!tk.known[m.id]) emit({ ev: "sent", id: m.id, kind: "fetch", via: "window-link", sender: "window", method: m.method, path: m.path }); }
    else if (m.op === "events") { tk.open[m.id] = 1; if (!tk.known[m.id]) emit({ ev: "sent", id: m.id, kind: "stream", via: "window-link", sender: "window", method: "GET", path: m.path }); }
    else if (m.op === "cancel") { delete tk.open[m.id]; emit({ ev: "ended", id: m.id, how: "cancelled" }); }
  }
  var post = MessagePort.prototype.postMessage;
  MessagePort.prototype.postMessage = function (message) {
    try { if (message && typeof message === "object" && typeof message.id === "string" && LINK_ID.test(message.id)) outgoing(this, message); } catch (e) { /* observing only */ }
    return post.apply(this, arguments);
  };
  return "installed";
})()`;
