/* eslint-disable */

/* OpenSprinkler App
 * Copyright (C) 2015 - present, Samer Albahra. All rights reserved.
 *
 * This file is part of the OpenSprinkler project <http://www.opensprinkler.com>.
 *
 * This program is free software; you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License version 3 as
 * published by the Free Software Foundation.
 */

describe("Notification Checks", function () {
	it("refreshes a stale notification count after replacing the header", function (done) {
		var notifications = OSApp.uiState.notifications,
			header = $("#header"),
			originalHeader = header.contents().detach();

		OSApp.uiState.notifications = [ {}, {} ];
		header.html("<span></span>");

		OSApp.UIDom.changeHeader({
			animate: false,
			rightBtn: {
				icon: "bell",
				class: "notifications",
				text: "<span class='notificationCount'>1</span>"
			}
		});

		setTimeout(function () {
			var error;
			try {
				assert.equal(header.find(".notificationCount").text(), "2");
			} catch (caught) {
				error = caught;
			} finally {
				OSApp.uiState.notifications = notifications;
				header.empty().append(originalHeader);
			}
			done(error);
		}, 0);
	});

	it("does not dismiss notifications when clearing for a controller reload", function () {
		var notifications = OSApp.uiState.notifications,
			off = sinon.stub().returns(true);

		OSApp.uiState.notifications = [ { off: off } ];
		OSApp.Notifications.clearNotifications();

		assert.isFalse(off.called);
		assert.lengthOf(OSApp.uiState.notifications, 0);
		OSApp.uiState.notifications = notifications;
		OSApp.Notifications.updateNotificationBadge();
	});

	it("runs dismissal handlers when the user clears all notifications", function () {
		var notifications = OSApp.uiState.notifications,
			off = sinon.stub().returns(true);

		OSApp.uiState.notifications = [ { off: off }, {} ];
		OSApp.Notifications.clearNotifications(true);

		assert.isTrue(off.calledOnce);
		assert.lengthOf(OSApp.uiState.notifications, 0);
		OSApp.uiState.notifications = notifications;
		OSApp.Notifications.updateNotificationBadge();
	});

	it("skips the remote access check when the controller has OpenThings Cloud enabled", function () {
		var session = OSApp.currentSession,
			saved = { ip: session.ip, token: session.token, controller: session.controller },
			ajax = sinon.stub($, "ajax").returns($.Deferred().promise());

		try {
			session.ip = "192.168.1.251";
			session.token = undefined;
			session.controller = { options: {}, settings: { otc: { en: 1 } } };

			OSApp.Network.checkPublicAccess(2728304343);
			assert.isFalse(ajax.called);

			session.controller.settings.otc = { en: 0 };
			OSApp.Network.checkPublicAccess(2728304343);
			assert.isTrue(ajax.calledOnce);
		} finally {
			ajax.restore();
			session.ip = saved.ip;
			session.token = saved.token;
			session.controller = saved.controller;
		}
	});

	it("remembers a dismissed remote access warning per controller", function () {
		var session = OSApp.currentSession,
			saved = { ip: session.ip, token: session.token, controller: session.controller,
				notifications: OSApp.uiState.notifications, ignored: OSApp.Storage.getItemSync("ignoreRemoteFailed") },
			ajax = sinon.stub($, "ajax").callsFake(function () {
				return $.Deferred().reject().promise();
			}),
			check = function (mac) {
				OSApp.uiState.notifications = [];
				session.controller = { options: {}, settings: { mac: mac } };
				OSApp.Network.checkPublicAccess(2728304343);
				return OSApp.uiState.notifications[0];
			};

		try {
			session.ip = "192.168.1.251";
			session.token = undefined;

			// The old app-wide flag no longer hides the warning
			OSApp.Storage.setItemSync("ignoreRemoteFailed", "1");
			var warning = check("AA:AA:AA:AA:AA:AA");
			assert.isObject(warning);

			assert.isTrue(warning.off());
			assert.isUndefined(check("AA:AA:AA:AA:AA:AA"));
			assert.isObject(check("BB:BB:BB:BB:BB:BB"));
		} finally {
			ajax.restore();
			session.ip = saved.ip;
			session.token = saved.token;
			session.controller = saved.controller;
			OSApp.uiState.notifications = saved.notifications;
			if (saved.ignored === null) {
				OSApp.Storage.removeItemSync("ignoreRemoteFailed");
			} else {
				OSApp.Storage.setItemSync("ignoreRemoteFailed", saved.ignored);
			}
			OSApp.Notifications.updateNotificationBadge();
		}
	});
});
