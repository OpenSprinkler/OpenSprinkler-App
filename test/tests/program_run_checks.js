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
		).data({ weatherPercent: 80, saFactor: null }).appendTo("body");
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

	it("runs the program through /mp with the dialog's weather and queue choices", function () {
		run();

		assert.isTrue(sendToOS.calledOnce);
		assert.equal(sendToOS.firstCall.args[0], "/mp?pw=&pid=0&uwt=1&qo=2");
		assert.isTrue(submitRunonce.notCalled);
		assert.isTrue(OSApp.UIDom.goBack.calledOnce);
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

	it("offers a labelled Run button on collapsed program rows", function () {
		OSApp.currentSession.controller.programs.pd[0][5] = "<b>Front</b>";
		var list = $(OSApp.Programs.makeAllPrograms());
		var button = list.find("#program-0 .program-run");

		assert.lengthOf(button, 1);
		assert.equal(button.attr("aria-label"), "Run <b>Front</b>");
		assert.equal(button.attr("title"), "Run <b>Front</b>");

		firmware = 209;
		assert.lengthOf($(OSApp.Programs.makeAllPrograms()).find(".program-run"), 0);
	});

	it("keeps a run-once copy on firmware without /mp queue options", function () {
		firmware = 2213;
		run();

		assert.isTrue(sendToOS.notCalled);
		assert.isTrue(submitRunonce.calledOnce);
		assert.deepEqual(submitRunonce.firstCall.args[0], [ 96, 0 ]);
	});
});
