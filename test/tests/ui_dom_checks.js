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

describe("UI DOM Checks", function () {
	before( function() {
		OSApp.UIDom.bindPanel();
	} );

	it( "Exposes OS3 and OS4 firmware updates only through configured direct URLs", function() {
		var session = OSApp.currentSession,
			originalOptions = session.controller.options,
			originalIp = session.ip,
			originalPrefix = session.prefix,
			originalToken = session.token,
			updateItem = $( "#sprinklers-settings .update-fw" ),
			updateLink = updateItem.find( "a" );

		try {
			session.controller.options = { hwv: 30, fwv: 221, fwm: 6, hp0: 80, hp1: 0 };
			session.ip = "sprinkler.local";
			session.prefix = "https://";
			session.token = undefined;
			$( "html" ).trigger( "datarefresh" );

			assert.isFalse( updateItem.hasClass( "hidden" ) );
			assert.equal( updateLink.attr( "href" ), "https://sprinkler.local/update" );

			session.controller.options.hwv = 40;
			session.ip = "";
			session.token = "12345678901234567890123456789012";
			$( "html" ).trigger( "datarefresh" );

			assert.isFalse( updateItem.hasClass( "hidden" ) );
			assert.equal( updateLink.attr( "href" ), "#" );
			assert.isTrue( updateLink.hasClass( "ui-state-disabled" ) );
			assert.isFalse( updateLink.hasClass( "iab" ) );
			assert.include( updateItem.find( ".update-fw-reason" ).text(), "local network connection" );

			session.ip = "sprinkler.local:8081";
			$( "html" ).trigger( "datarefresh" );
			assert.equal( updateLink.attr( "href" ), "https://sprinkler.local:8081/update" );
			assert.isTrue( updateLink.hasClass( "iab" ) );

			session.controller.options.hwv = 255;
			$( "html" ).trigger( "datarefresh" );
			assert.isTrue( updateItem.hasClass( "hidden" ) );
		} finally {
			session.controller.options = originalOptions;
			session.ip = originalIp;
			session.prefix = originalPrefix;
			session.token = originalToken;
			$( "html" ).trigger( "datarefresh" );
		}
	} );

	it( "Reports failed special-station export preparation and permits retry", function() {
		var controller = OSApp.currentSession.controller,
			stnSpe = controller.stations.stn_spe,
			special = controller.special,
			specialUnavailable = controller.specialUnavailable,
			sendToOS = sinon.stub( OSApp.Firmware, "sendToOS" ),
			exportMethod = sinon.stub( OSApp.ImportExport, "getExportMethod" ),
			showError = sinon.stub( OSApp.Errors, "showError" ),
			button = $( "#sprinklers-settings .export_config" );

		try {
			controller.stations.stn_spe = [ 1 ];
			sendToOS.onFirstCall().returns( $.Deferred().reject( { status: 404 } ).promise() );
			sendToOS.onSecondCall().returns( $.Deferred().resolve( { "0": { st: 1, sd: "code" } } ).promise() );

			button.trigger( "click" );
			assert.isTrue( sendToOS.calledOnceWith( "/je?pw=" ) );
			assert.isFalse( exportMethod.called );
			assert.isTrue( showError.calledOnce );
			assert.include( showError.firstCall.args[ 0 ], "Unable to load station configuration." );

			button.trigger( "click" );
			assert.isTrue( sendToOS.calledTwice );
			assert.isTrue( exportMethod.calledOnce );
			assert.equal( controller.special[ 0 ].st, 1 );
		} finally {
			controller.stations.stn_spe = stnSpe;
			controller.special = special;
			controller.specialUnavailable = specialUnavailable;
			sendToOS.restore();
			exportMethod.restore();
			showError.restore();
		}
	} );

	it( "Only handles sensor keyboard shortcuts when the controller supports sensors", function() {
		var controller = OSApp.currentSession.controller,
			hadSensors = Object.prototype.hasOwnProperty.call( controller, "sensors" ),
			originalSensors = controller.sensors,
			changePage = sinon.stub( OSApp.UIDom, "changePage" );

		try {
			delete controller.sensors;
			OSApp.UIDom.handleKeydown( $.Event( "keydown", { keyCode: 83, altKey: true } ) );
			OSApp.UIDom.handleKeydown( $.Event( "keydown", { keyCode: 71, altKey: true } ) );
			assert.equal( changePage.callCount, 0 );

			controller.sensors = { sn: [] };
			OSApp.UIDom.handleKeydown( $.Event( "keydown", {
				keyCode: 83,
				altKey: true,
				target: $( "<select></select>" ).get( 0 )
			} ) );
			OSApp.UIDom.handleKeydown( $.Event( "keydown", {
				keyCode: 71,
				altKey: true,
				target: $( "<div contenteditable='true'></div>" ).get( 0 )
			} ) );
			assert.equal( changePage.callCount, 0 );

			OSApp.UIDom.handleKeydown( $.Event( "keydown", { keyCode: 83, altKey: true } ) );
			OSApp.UIDom.handleKeydown( $.Event( "keydown", { keyCode: 71, altKey: true } ) );
			assert.equal( changePage.callCount, 2 );
			assert.deepEqual( changePage.firstCall.args, [ "#sensors" ] );
			assert.deepEqual( changePage.secondCall.args, [ "#sensor-logs" ] );
		} finally {
			changePage.restore();
			if ( hadSensors ) {
				controller.sensors = originalSensors;
			} else {
				delete controller.sensors;
			}
		}
	} );

	it( "Prevents navigation to sensor pages when the controller does not support them", function() {
		var controller = OSApp.currentSession.controller,
			hadSensors = Object.prototype.hasOwnProperty.call( controller, "sensors" ),
			originalSensors = controller.sensors;

		try {
			delete controller.sensors;
			[ "#sensors", "#add-sensor", "#sensor-logs" ].forEach( function( hash ) {
				var event = $.Event( "pagebeforechange" );
				$.mobile.document.trigger( event, { toPage: hash, options: {} } );
				assert.isTrue( event.isDefaultPrevented(), hash + " should be blocked" );
			} );
		} finally {
			if ( hadSensors ) {
				controller.sensors = originalSensors;
			} else {
				delete controller.sensors;
			}
		}
	} );

	it( "Renders duration titles and help text without interpreting controller markup", function() {
		var maliciousName = "<img id='duration-title-injection'>Station";
		var openPopup = sinon.stub( OSApp.UIDom, "openPopup" ).callsFake( function( popup ) {
			popup.appendTo( "body" );
		} );

		try {
			OSApp.UIDom.showDurationBox( {
				title: maliciousName,
				helptext: "Run " + maliciousName,
				maximum: 60
			} );

			assert.lengthOf( $( "#durationBox #duration-title-injection" ), 0 );
			assert.equal( $( "#durationBox .duration-title" ).text(), maliciousName );
			assert.equal( $( "#durationBox .rain-desc" ).text(), "Run " + maliciousName );
		} finally {
			$( "#durationBox" ).remove();
			openPopup.restore();
		}
	} );

	it( "Fills duration fields from presets without submitting", function() {
		var callback = sinon.spy();
		var openPopup = sinon.stub( OSApp.UIDom, "openPopup" ).callsFake( function( popup ) {
			popup.appendTo( "body" );
		} );

		try {
			OSApp.UIDom.showDurationBox( {
				maximum: 64800,
				preventCompression: true,
				presets: [ 60, 3600, 86400 ],
				callback: callback
			} );

			var presets = $( "#durationBox .duration-preset" );
			assert.deepEqual( presets.map( function() { return $( this ).text(); } ).get(), [ "1m", "1h" ],
				"presets above the maximum are left out" );
			assert.equal( $( "#durationBox .duration-presets-label" ).text(), "Presets:" );

			presets.eq( 1 ).trigger( "click" );
			assert.equal( $( "#durationBox .hours" ).val(), "1" );
			assert.equal( $( "#durationBox .minutes" ).val(), "0" );
			assert.equal( $( "#durationBox .seconds" ).val(), "0" );
			assert.isTrue( callback.notCalled );
		} finally {
			$( "#durationBox" ).remove();
			openPopup.restore();
		}
	} );

	it( "Opens in-app browser pages with visible toolbar buttons and a Done close button", function() {
		[ true, false ].forEach( function( noScale ) {
			var options = OSApp.UIDom.getInAppBrowserOptions( noScale );

			assert.include( options, "navigationbuttoncolor=#FFFFFF" );
			assert.include( options, "closebuttoncolor=#FFFFFF" );
			assert.include( options, "closebuttoncaption=Done" );
			assert.include( options, "enableViewportScale=" + ( noScale ? "no" : "yes" ) );
		} );
	} );

	it( "Opens in-app browser links as a normal tab in desktop browsers", function() {
		var open = sinon.stub( window, "open" );

		try {
			OSApp.UIDom.openInAppBrowser( "https://example.com/", false );
			assert.isTrue( open.calledOnce );
			assert.deepEqual( open.firstCall.args, [ "https://example.com/", "_blank" ] );
		} finally {
			open.restore();
		}
	} );
} );
