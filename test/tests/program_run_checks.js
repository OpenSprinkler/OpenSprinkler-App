/* eslint-disable */

/* OpenSprinkler App
 * Copyright (C) 2015 - present, Samer Albahra. All rights reserved.
 *
 * This file is part of the OpenSprinkler project <http://opensprinkler.com>.
 *
 * This program is free software; you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License version 3 as
 * published by the Free Software Foundation.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 */

describe("Program Run Checks", function () {
	var controller;
	var sandbox;
	var popup;
	var sendToOS;
	var submitRunonce;
	var firmware;

	beforeEach(function () {
		controller = OSApp.currentSession.controller;
		OSApp.currentSession.controller = {
			options: { fwv: 221, fwm: 5, wl: 100 },
			settings: {},
			stations: { snames: [ "Station 1" ] },
			programs: { pd: [ [ 3, 1, 0, [ 60, 0, 0, -1 ], [ 120 ], "Front Lawn" ] ] }
		};

		sandbox = sinon.createSandbox();
		firmware = 2215;
		sandbox.stub(OSApp.Firmware, "checkOSVersion").callsFake(function (version) {
			return version <= firmware;
		});
		sandbox.stub(OSApp.Programs, "openRunProgramDialog");
		sandbox.stub(OSApp.StationQueue, "isActive").returns(-1);
		sandbox.stub(OSApp.Status, "refreshStatus");
		sandbox.stub(OSApp.UIDom, "goBack");
		sandbox.stub($.mobile, "loading");
		sandbox.stub($.fn, "popup").returnsThis();
		sendToOS = sandbox.stub(OSApp.Firmware, "sendToOS").returns($.Deferred().resolve({ result: 1 }).promise());
		submitRunonce = sandbox.stub(OSApp.Stations, "submitRunonce");

		popup = $(
			"<div id='run-program-dialog'>" +
			"<button id='rp-run'></button>" +
			"<input type='checkbox' id='rp-apply-wl' checked>" +
			"<input type='checkbox' id='rp-apply-sa'>" +
			"<input type='checkbox' id='rp-create-single' checked>" +
			"</div>"
		).data({ weatherPercent: 80, weatherFromFirmware: true, saFactor: null }).appendTo("body");
	});

	afterEach(function () {
		popup.remove();
		sandbox.restore();
		OSApp.currentSession.controller = controller;
	});

	function run() {
		OSApp.Programs.runProgram(0);
		popup.find("#rp-run").trigger("click");
	}

	it("starts programs with /mp only when the firmware supports the chosen options", function () {
		firmware = 2213;
		assert.isFalse(OSApp.Programs.canUseManualProgramStart({}));

		firmware = 2214;
		assert.isTrue(OSApp.Programs.canUseManualProgramStart({}));
		assert.isFalse(OSApp.Programs.canUseManualProgramStart({ applySensor: true }));
		assert.isFalse(OSApp.Programs.canUseManualProgramStart({ includeRepeats: true }));

		firmware = 2215;
		assert.isTrue(OSApp.Programs.canUseManualProgramStart({ applySensor: true }));
		assert.isFalse(OSApp.Programs.canUseManualProgramStart({ applySensor: true, includeRepeats: true }));
	});

	it("uses /mp for weather only when the firmware applies the percentage the dialog shows", function () {
		firmware = 2214;
		assert.isFalse(OSApp.Programs.canUseManualProgramStart({ applyWeather: true, weatherFromFirmware: true }),
			"2.2.1(4) applies the global watering level, not the program's percentage");

		firmware = 2215;
		assert.isTrue(OSApp.Programs.canUseManualProgramStart({ applyWeather: true, weatherFromFirmware: true }));
		assert.isFalse(OSApp.Programs.canUseManualProgramStart({ applyWeather: true, weatherFromFirmware: false }),
			"a percentage the app computed itself may differ from the firmware's");
	});

	it("runs the program through /mp with the dialog's weather and queue choices, without retries", function () {
		run();

		assert.isTrue(sendToOS.calledOnce);
		assert.equal(sendToOS.firstCall.args[0], "/mp?pw=&pid=0&uwt=1&qo=2");
		assert.isTrue(sendToOS.firstCall.args[2].noRetry);
		assert.isTrue(submitRunonce.notCalled);
		assert.isTrue(OSApp.UIDom.goBack.calledOnce);
	});

	it("keeps a run-once copy when the dialog's weather percentage didn't come from the firmware", function () {
		popup.data({ weatherFromFirmware: false });
		run();

		assert.isTrue(sendToOS.notCalled);
		assert.deepEqual(submitRunonce.firstCall.args[0], [ 96, 0 ]);
	});

	it("keeps a run-once copy for weather on 2.2.1(4) but uses /mp there without weather", function () {
		firmware = 2214;
		run();
		assert.isTrue(sendToOS.notCalled);
		assert.deepEqual(submitRunonce.firstCall.args[0], [ 96, 0 ]);

		popup.find("#rp-apply-wl").prop("checked", false);
		run();
		assert.equal(sendToOS.lastCall.args[0], "/mp?pw=&pid=0&uwt=0&qo=2");
	});

	it("warns that the start is unconfirmed when the controller doesn't respond", function () {
		var showError = sandbox.stub(OSApp.Errors, "showError");
		sendToOS.returns($.Deferred().reject({ status: 0, statusText: "timeout" }).promise());
		run();

		assert.isTrue(showError.calledOnce);
		assert.match(showError.firstCall.args[0], /did not confirm/);
		assert.isTrue(OSApp.UIDom.goBack.notCalled);
	});

	it("leaves firmware rejections to the request's own error message", function () {
		var showError = sandbox.stub(OSApp.Errors, "showError");
		sendToOS.returns($.Deferred().reject({ result: 48 }).promise());
		run();

		assert.isTrue(showError.notCalled);
	});

	it("asks the firmware for sensor adjustment only when it is available", function () {
		popup.find("#rp-apply-sa").prop("checked", true);
		popup.data({ saFactor: 0.5, saUnavailable: false });
		run();
		assert.equal(sendToOS.lastCall.args[0], "/mp?pw=&pid=0&uwt=1&qo=2&usa=1");

		popup.data({ saFactor: 1, saUnavailable: true });
		run();
		assert.equal(sendToOS.lastCall.args[0], "/mp?pw=&pid=0&uwt=1&qo=2");
	});

	it("keeps a run-once copy for repeat runs, which /mp cannot schedule", function () {
		OSApp.currentSession.controller.programs.pd[0][3] = [ 60, 2, 30, -1 ];
		run();

		assert.isTrue(sendToOS.notCalled);
		assert.isTrue(submitRunonce.calledOnce);
		assert.deepEqual(submitRunonce.firstCall.args.slice(0, 3), [ [ 96, 0 ], 30, 2 ]);
	});

	it("offers labelled, keyboard-focusable Copy and Run buttons on collapsed program rows", function () {
		OSApp.currentSession.controller.programs.pd[0][5] = "<b>Front</b>";
		var list = $(OSApp.Programs.makeAllPrograms());
		var button = list.find("#program-0 .program-run");
		var copy = list.find("#program-0 .program-copy");

		assert.lengthOf(button, 1);
		assert.equal(button.prop("tagName"), "BUTTON");
		assert.equal(button.attr("type"), "button");
		assert.equal(button.attr("aria-label"), "Run <b>Front</b>");
		assert.equal(button.attr("title"), "Run <b>Front</b>");

		assert.lengthOf(copy, 1);
		assert.equal(copy.prop("tagName"), "BUTTON");
		assert.equal(copy.attr("type"), "button");
		assert.equal(copy.attr("aria-label"), "Copy <b>Front</b>");
		assert.equal(list.find("#program-0 .move-up").attr("title"), "Move up");

		firmware = 209;
		assert.lengthOf($(OSApp.Programs.makeAllPrograms()).find(".program-run"), 0);
	});

	it("keeps the row Run tooltip once program adjustments load", function () {
		var button = $("<button title='Run Front Lawn'></button>").appendTo("body");
		var request = $.Deferred();

		OSApp.Programs.waitForProgramAdjustments(button, OSApp.currentSession.controller, request.promise());
		assert.isUndefined(button.attr("title"));
		request.resolve({ jpa: [ { wa: 1, sa: 1, ta: 1 } ] });

		assert.equal(button.attr("title"), "Run Front Lawn");
		button.remove();
	});

	it("names a copied program 'Copy of' its source, within the firmware name size", function () {
		assert.equal(OSApp.Programs.copyProgramName("Front Lawn"), "Copy of Front Lawn");

		OSApp.currentSession.controller.programs.pnsize = 12;
		assert.equal(OSApp.Programs.copyProgramName("Front Lawn"), "Copy of Fron");
	});

	it("keeps a run-once copy on firmware without /mp queue options", function () {
		firmware = 2213;
		run();

		assert.isTrue(sendToOS.notCalled);
		assert.isTrue(submitRunonce.calledOnce);
		assert.deepEqual(submitRunonce.firstCall.args[0], [ 96, 0 ]);
	});
});
