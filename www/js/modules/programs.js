/* global $, vis */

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

// Configure module
var OSApp = OSApp || {};
OSApp.Programs = OSApp.Programs || {};

OSApp.Programs.bindPreviewTouchDetails = function( timeline, element, items ) {
	var timer, origin, active = false, held = false,
		byId = new Map( items.map( function( item ) { return [ item.id, item ]; } ) ),
		tip = $( "<div class='preview-touch-details' role='status'></div>" ).hide().appendTo( document.body );
	function cancel() { clearTimeout( timer ); timer = null; }
	function start( event ) {
		cancel();
		tip.hide();
		if ( event.touches.length !== 1 ) { active = false; return; }
		held = false;
		active = element.contains( event.target );
		if ( !active ) { return; }
		element.classList.add( "preview-touch-active" );
		var touch = event.touches[ 0 ],
			item = byId.get( timeline.getEventProperties( {
				target: event.target, clientX: touch.clientX, clientY: touch.clientY,
				pageX: touch.pageX, pageY: touch.pageY
			} ).item );
		if ( !item ) { return; }
		origin = { x: touch.clientX, y: touch.clientY };
		timer = setTimeout( function() {
			held = true;
			tip.text( item.previewDetails ).show();
			tip.css( {
				left: Math.max( 8, Math.min( origin.x, window.innerWidth - tip.outerWidth() - 8 ) ),
				top: Math.max( 8, origin.y - tip.outerHeight() - 16 )
			} );
		}, 500 );
	}
	function move( event ) {
		if ( !active || !origin ) { return; }
		var touch = event.touches[ 0 ];
		if ( event.touches.length !== 1 || Math.abs( touch.clientX - origin.x ) > 8 || Math.abs( touch.clientY - origin.y ) > 8 ) {
			cancel(); tip.hide();
		}
	}
	function end() { cancel(); active = false; }
	function dismiss() { end(); tip.hide(); }
	function mouse( event ) {
		if ( event.pointerType === "mouse" ) {
			held = false; dismiss(); element.classList.remove( "preview-touch-active" );
		}
	}
	function contextMenu( event ) {
		if ( element.contains( event.target ) && ( active || held ) ) { event.preventDefault(); }
	}
	var handlers = { touchstart: start, touchmove: move, touchend: end, touchcancel: dismiss, pointerdown: mouse, pointermove: mouse, contextmenu: contextMenu };
	Object.keys( handlers ).forEach( function( name ) { document.addEventListener( name, handlers[ name ], true ); } );
	window.addEventListener( "resize", dismiss );
	return {
		suppressesSelection: function( event ) {
			if ( held || ( active && event?.type === "press" ) ) {
				timeline.setSelection( [] );
				return true;
			}
			return false;
		},
		destroy: function() {
			cancel(); tip.remove();
			element.classList.remove( "preview-touch-active" );
			Object.keys( handlers ).forEach( function( name ) { document.removeEventListener( name, handlers[ name ], true ); } );
			window.removeEventListener( "resize", dismiss );
		}
	};
};

OSApp.Programs.displayPage = function(programId) {
	// Program management functions
	var adjustmentRequest = null,
		page = $(`
		<div data-role="page" id="programs">
			<div class="ui-content" role="main" id="programs_list">
			</div>
		</div>
	`);

	page
		.on( "programrefresh", function() {
			updateContent();
			updateAdjustmentData();
		} )
		.on( "pagehide", function() {
			adjustmentRequest = null;
			OSApp.Programs.destroySensorAdjustmentCharts( page );
			page.detach();
		} )
		.on( "pageshow", updateAdjustmentData )
		.on( "pagebeforeshow", function() {
			OSApp.Programs.updateProgramHeader();

			if ( typeof expandId !== "number" && OSApp.currentSession.controller.programs.pd.length === 1 ) {
				programId = 0;
			}

			if ( typeof programId === "number" ) {
				page.find( "fieldset[data-collapsed='false']" ).collapsible( "collapse" );
				$( "#program-" + programId ).collapsible( "expand" );
			}
		} );

	function updateAdjustmentData() {
		if ( !OSApp.Supported.sensors() ) {
			return;
		}

		var controller = OSApp.currentSession.controller,
			request = OSApp.Firmware.sendToOS( "/jpa?pw=", "json" );

		OSApp.Programs.clearProgramAdjustmentData( controller );
		adjustmentRequest = request;
		OSApp.Programs.waitForProgramAdjustments( page.find( "[id^='run-'], .program-run" ), controller, request );
		function loadFailed() {
			if ( adjustmentRequest === request && OSApp.currentSession.controller === controller ) {
				OSApp.Errors.showError( OSApp.Language._( "Unable to load program adjustments. Try again." ) );
			}
		}
		request.done( function( data ) {
			if ( adjustmentRequest !== request || OSApp.currentSession.controller !== controller ) {
				return;
			}
			if ( !OSApp.Programs.isProgramAdjustmentDataValid( data, controller ) ) {
				loadFailed();
				return;
			}
			OSApp.Programs.cacheProgramAdjustmentData( controller, data );
		} ).fail( function( error ) {
			if ( !error || error.status !== 401 ) {
				loadFailed();
			}
		} );
	}

	function updateContent() {
		var list = $( OSApp.Programs.makeAllPrograms() );

		list.find( "[id^=program-]" ).on( {
			collapsiblecollapse: function() {
				var pid = $( this ).attr( "id" ).split( "-" )[ 1 ];
				var select = $( "#d-" + pid );
				if ( select.length && select.data( "mobile-selectmenu" ) ) {
					select.selectmenu( "destroy" );
				}
				$( "#d-" + pid + "-listbox" ).remove();
				OSApp.Programs.destroySensorAdjustmentCharts( this );
				$( this ).find( ".ui-collapsible-content" ).empty();
			},
			collapsiblebeforecollapse: function( e ) {
				var program = $( this ),
					changed = program.find( ".hasChanges" );

				if ( changed.length ) {
					OSApp.UIDom.areYouSure( OSApp.Language._( "Do you want to save your changes?" ), "", function() {
						changed.removeClass( "hasChanges" ).click();
						program.collapsible( "collapse" );
					}, function() {
						changed.removeClass( "hasChanges" );
						program.collapsible( "collapse" );
					} );
					e.preventDefault();
				}
			},
			collapsibleexpand: function() {
				OSApp.Programs.expandProgram( $( this ), function() {
					return adjustmentRequest;
				} );
			}
		} );

		if ( OSApp.Firmware.checkOSVersion( 210 ) ) {
			list.find( ".move-up" ).removeClass( "hidden" ).on( "click", function() {
				var group = $( this ).parents( "fieldset" ),
					pid = parseInt( group.attr( "id" ).split( "-" )[ 1 ] );

				$.mobile.loading( "show" );

				OSApp.Firmware.sendToOS( "/up?pw=&pid=" + pid ).then( function() {
					return OSApp.Sites.updateControllerPrograms( function() {
						page.trigger( "programrefresh" );
						OSApp.Programs.updateProgramHeader();
					} );
				} ).always( function() {
					$.mobile.loading( "hide" );
				} );

				return false;
			} );
		}

		list.find( ".program-run" ).on( "click", function() {
			if ( !$( this ).prop( "disabled" ) ) {
				OSApp.Programs.runProgram( parseInt( $( this ).parents( "fieldset" ).attr( "id" ).split( "-" )[ 1 ] ) );
			}

			return false;
		} );

		list.find( ".program-copy" ).on( "click", function() {
			var copyID = parseInt( $( this ).parents( "fieldset" ).attr( "id" ).split( "-" )[ 1 ] );

			OSApp.UIDom.changePage( "#addprogram", {
				copyID: copyID
			} );

			return false;
		} );

		OSApp.Programs.destroySensorAdjustmentCharts( page.find( "#programs_list" ) );
		page.find( "#programs_list" ).html( list.enhanceWithin() );
		OSApp.Programs.updateProgramHeader();
	}

	function begin() {
		OSApp.UIDom.changeHeader( {
			title: OSApp.Language._( "Programs" ),
			leftBtn: {
				icon: "carat-l",
				text: OSApp.Language._( "Back" ),
				class: "ui-toolbar-back-btn",
				on: OSApp.UIDom.checkChangesBeforeBack
			},
			rightBtn: {
				icon: "plus",
				text: OSApp.Language._( "Add" ),
				on: function() {
					OSApp.UIDom.checkChanges( function() {
						OSApp.UIDom.changePage( "#addprogram" );
					} );
				}
			}

		} );

		updateContent();

		$( "#programs" ).remove();
		$.mobile.pageContainer.append( page );
	}

	return begin();
};

OSApp.Programs.displayPageManual = function() {
	// Manual control functions
	var page = $( "<div data-role='page' id='manual'>" +
			"<div class='ui-content' role='main'>" +
			"<p class='center'>" + OSApp.Language._( "With manual mode turned on, tap a station to toggle it." ) + "</p>" +
			"<fieldset data-role='collapsible' data-collapsed='false' data-mini='true'>" +
			"<legend>" + OSApp.Language._( "Options" ) + "</legend>" +
			"<div class='ui-field-contain'>" +
			"<label for='mmm'><b>" + OSApp.Language._( "Manual Mode" ) + "</b></label>" +
			"<input type='checkbox' data-on-text='On' data-off-text='Off' data-role='flipswitch' name='mmm' id='mmm'>" +
			"</div>" +
			"<p class='rain-desc smaller center' style='padding-top:5px'>" +
			OSApp.Language._( "Station timer prevents a station from running indefinitely and will automatically turn it off after the set duration (or when toggled off)" ) +
			"</p>" +
			"<div class='ui-field-contain duration-input'>" +
			"<label for='auto-off'><b>" + OSApp.Language._( "Station Timer" ) + "</b></label>" +
			"<button data-mini='true' name='auto-off' id='auto-off' value='3600'>1h</button>" +
			"</div>" +
			"</fieldset>" +
			"<div id='manual-station-list'>" +
			"</div>" +
			"</div>" +
			"</div>" ),
		checkToggle = function( currPos ) {
			OSApp.Sites.updateControllerStatus().done( function() {
				var item = listitems.eq( currPos ).find( "a" );

				if ( OSApp.currentSession.controller.options.mas ) {
					if ( OSApp.currentSession.controller.status[ OSApp.currentSession.controller.options.mas - 1 ] ) {
						listitems.eq( OSApp.currentSession.controller.options.mas - 1 ).addClass( "green" );
					} else {
						listitems.eq( OSApp.currentSession.controller.options.mas - 1 ).removeClass( "green" );
					}
				}

				item.text( OSApp.Stations.getName(currPos) );

				if ( OSApp.currentSession.controller.status[ currPos ] ) {
					item.removeClass( "yellow" ).addClass( "green" );
				} else {
					item.removeClass( "green yellow" );
				}
			} );
		},
		toggle = function() {
			if ( !OSApp.currentSession.controller.settings.mm ) {
				OSApp.Errors.showError( OSApp.Language._( "Manual mode is not enabled. Please enable manual mode then try again." ) );
				return false;
			}

			var anchor = $( this ),
				item = anchor.closest( "li" ),
				currPos = listitems.index( item ),
				sid = currPos + 1,
				dur = autoOff.val();

			if ( anchor.hasClass( "yellow" ) ) {
				return false;
			}

			if ( OSApp.currentSession.controller.status[ currPos ] ) {
				if ( OSApp.Firmware.checkOSPiVersion( "2.1" ) ) {
					dest = "/sn?sid=" + sid + "&set_to=0&pw=";
				} else {
					dest = "/sn" + sid + "=0";
				}
			} else {
				if ( OSApp.Firmware.checkOSPiVersion( "2.1" ) ) {
					dest = "/sn?sid=" + sid + "&set_to=1&set_time=" + dur + "&pw=";
				} else {
					dest = "/sn" + sid + "=1&t=" + dur;
				}
			}

			anchor.removeClass( "green" ).addClass( "yellow" );
			anchor.html( "<p class='ui-icon ui-icon-loading mini-load'></p>" );

			OSApp.Firmware.sendToOS( dest ).always(
				function() {

					// The device usually replies before the station has actually toggled. Delay in order to wait for the station's to toggle.
					setTimeout( checkToggle, 1000, currPos );
				}
			);

			return false;
		},
		autoOff = page.find( "#auto-off" ),
		dest, mmlist, listitems;

	page.on( "pagehide", function() {
		page.detach();
	} );

	OSApp.Storage.get( "autoOff", function( data ) {
		if ( !data.autoOff ) {
			return;
		}
		autoOff.val( data.autoOff );
		autoOff.text( OSApp.Dates.dhms2str( OSApp.Dates.sec2dhms( data.autoOff ) ) );
	} );

	autoOff.on( "click", function() {
		var dur = $( this ),
			name = page.find( "label[for='" + dur.attr( "id" ) + "']" ).text();

		OSApp.UIDom.showDurationBox( {
			seconds: dur.val(),
			title: name,
			callback: function( result ) {
				dur.val( result );
				dur.text( OSApp.Dates.dhms2str( OSApp.Dates.sec2dhms( result ) ) );
				OSApp.Storage.set( { "autoOff": result } );
			},
			maximum: 32768
		} );

		return false;
	} );

	page.find( "#mmm" ).on( "change", OSApp.UIDom.flipSwitched );

	function begin() {
		var list = "<li data-role='list-divider' data-theme='a'>" + OSApp.Language._( "Sprinkler Stations" ) + "</li>";

		page.find( "#mmm" ).prop( "checked", OSApp.currentSession.controller.settings.mm ? true : false );

		$.each( OSApp.currentSession.controller.stations.snames, function( i, station ) {
			if ( OSApp.Stations.isMaster( i ) ) {
				list += "<li data-icon='false' class='center" + ( ( OSApp.currentSession.controller.status[ i ] ) ? " green" : "" ) +
					( OSApp.Stations.isDisabled( i ) ? " station-hidden' style='display:none" : "" ) + "'>" + station + " (" + OSApp.Language._( "Master" ) + ")</li>";
			} else {
				list += "<li data-icon='false'><a class='mm_station center" + ( ( OSApp.currentSession.controller.status[ i ] ) ? " green" : "" ) +
					( OSApp.Stations.isDisabled( i ) ? " station-hidden' style='display:none" : "" ) + "'>" + station + "</a></li>";
			}
		} );

		mmlist = $( "<ul data-role='listview' data-inset='true' id='mm_list'>" + list + "</ul>" );
		listitems = mmlist.children( "li" ).slice( 1 );
		mmlist.find( ".mm_station" ).on( "vclick", toggle );
		page.find( "#manual-station-list" ).html( mmlist ).enhanceWithin();

		OSApp.UIDom.changeHeader( {
			title: OSApp.Language._( "Manual Control" ),
			leftBtn: {
				icon: "carat-l",
				text: OSApp.Language._( "Back" ),
				class: "ui-toolbar-back-btn",
				on: OSApp.UIDom.goBack
			}
		} );

		$( "#manual" ).remove();
		$.mobile.pageContainer.append( page );
	}

	return begin();
};

OSApp.Programs.displayPageRunOnce = function() {
	// Runonce functions
	var page = $( "<div data-role='page' id='runonce'>" +
			"<div class='ui-content' role='main' id='runonce_list'>" +
			"</div>" +
			"</div>" ),
		updateLastRun = function( data ) {
			rprogs.l = data;
			$( "<option value='l' selected='selected'>" + OSApp.Language._( "Last Used Program" ) + "</option>" )
				.insertAfter( page.find( "#rprog" ).find( "option[value='t']" ) );
			fillRunonce( data );
		},
		resetRunonce = function() {
			page.find( "[id^='zone-']" ).val( 0 ).text( "0s" ).removeClass( "green" );
			page.find( "#interval-runonce" ).val( 0 ).text( OSApp.Dates.dhms2str(0) );
			page.find( "#repeat-runonce" ).val( 0 ).text( 0 );
			return false;
		},
		fillRunonce = function( data, repeat, interval ) {
			resetRunonce();
			page.find( "[id^='zone-']" ).each( function( a, b ) {
				if ( OSApp.Stations.isMaster( a ) ) {
					return;
				}

				var ele = $( b );
				ele.val( data[ a ] ).text( OSApp.Dates.getDurationText( data[ a ] ) );
				if ( data[ a ] > 0 ) {
					ele.addClass( "green" );
				} else {
					ele.removeClass( "green" );
				}
			} );

			if( OSApp.Supported.repeatedRunonce() ){
				if(typeof repeat === "number"){
					page.find("#repeat-runonce").val( repeat ).text( repeat );
				}
				if(typeof interval === "number"){
					page.find("#interval-runonce").val( interval * 60 ).text( OSApp.Dates.dhms2str( OSApp.Dates.sec2dhms( interval * 60 ) ) );
				}
			}
		},
		i, list, quickPick, progs, rprogs, repeats, intervals, z, program, name;

	page.on( "pagehide", function() {
		page.detach();
	} );

	function begin() {
		list = "<p class='center'>" + OSApp.Language._( "Zero value excludes the station from the run-once program." ) + "</p>";
		progs = [];
		repeats = [];
		intervals = [];

		if ( OSApp.currentSession.controller.programs.pd.length ) {
			for ( z = 0; z < OSApp.currentSession.controller.programs.pd.length; z++ ) {
				program = OSApp.Programs.readProgram( OSApp.currentSession.controller.programs.pd[ z ] );
				var prog = [];

				if ( OSApp.Firmware.checkOSVersion( 210 ) ) {
					prog = program.stations;
				} else {
					var setStations = program.stations.split( "" );
					for ( i = 0; i < OSApp.currentSession.controller.stations.snames.length; i++ ) {
						prog.push( ( parseInt( setStations[ i ] ) ) ? program.duration : 0 );
					}
				}

				progs.push( prog );

				if ( OSApp.Supported.repeatedRunonce() ){
					repeats.push( program.repeat );
					intervals.push( program.interval );

				}
			}
		}
		rprogs = progs;

		quickPick = "<select data-mini='true' name='rprog' id='rprog'>" +
			"<option value='t'>" + OSApp.Language._( "Test All Stations" ) + "</option><option value='s' selected='selected'>" + OSApp.Language._( "Quick Programs" ) + "</option>";

		for ( i = 0; i < progs.length; i++ ) {
			if ( OSApp.Firmware.checkOSVersion( 210 ) ) {
				name = OSApp.currentSession.controller.programs.pd[ i ][ 5 ];
			} else {
				name = OSApp.Language._( "Program" ) + " " + ( i + 1 );
			}
			quickPick += "<option value='" + i + "'>" + OSApp.Utils.htmlEscape( name ) + "</option>";
		}
		quickPick += "</select>";
		list += quickPick + "<form>";
		$.each( OSApp.currentSession.controller.stations.snames, function( i ) {
			if ( OSApp.Stations.isMaster( i ) ) {
				list += "<div class='ui-field-contain duration-input" + ( OSApp.Stations.isDisabled( i ) ? " station-hidden' style='display:none" : "" ) + "'>" +
					"<label for='zone-" + i + "'>" + OSApp.Utils.htmlEscape( OSApp.Stations.getName( i ) ) + ":</label>" +
					"<button disabled='true' data-mini='true' name='zone-" + i + "' id='zone-" + i + "' value='0'>" + OSApp.Language._( "Master" ) + "</button></div>";
			} else {
				list += "<div class='ui-field-contain duration-input" + ( OSApp.Stations.isDisabled( i ) ? " station-hidden' style='display:none" : "" ) + "'>" +
					"<label for='zone-" + i + "'>" + OSApp.Utils.htmlEscape( OSApp.Stations.getName( i ) ) + ":</label>" +
					"<button data-mini='true' name='zone-" + i + "' id='zone-" + i + "' value='0'>0s</button></div>";
			}
		} );

		list += "</form>";

		if( OSApp.Supported.repeatedRunonce() ){
			// Show repeating start time options
			list += "<div id='input_stype_repeat-runonce'>";
			list += "<div class='ui-grid-a'>";
			list += "<div class='ui-block-a'><label class='pad_buttons center' for='interval-runonce'>" + OSApp.Language._( "Repeat Every" ) + "</label>" +
				"<button class='pad_buttons' data-mini='true' name='interval-runonce' id='interval-runonce' " +
					"value='0'>" + OSApp.Dates.dhms2str( 0 ) + "</button></div>";
			list += "<div class='ui-block-b'><label class='pad_buttons center' for='repeat-runonce'>" + OSApp.Language._( "Repeat Count" ) + "</label>" +
				"<button class='pad_buttons' data-mini='true' name='repeat-runonce' id='repeat-runonce' value='0'>0</button></div>";
			list += "</div></div>";
		}

		var currentWL = OSApp.currentSession.controller.options.wl ?? 100;
		list += "<hr class='section-divider'>";
		list += "<fieldset data-role='controlgroup' data-mini='true' style='margin:0;'>" +
			"<legend class='center'><b>" + OSApp.Language._( "Adjustment Option" ) + "</b></legend>" +
			"<label for='wl-none'>" +
				"<input type='radio' name='wl-runonce' id='wl-none' value='none' checked='checked'>" +
				OSApp.Language._( "No Adjustment" ) +
			"</label>" +
			"<label for='wl-current'>" +
				"<input type='radio' name='wl-runonce' id='wl-current' value='current'>" +
				OSApp.Language._( "Apply Current Weather Adjustment" ) + " <span id='wl-current-pct'>(" + currentWL + "%)</span>" +
			"</label>" +
			"<label for='wl-custom'>" +
				"<input type='radio' name='wl-runonce' id='wl-custom' value='custom'>" +
				OSApp.Language._( "Apply Custom Adjustment" ) +
			"</label>" +
		"</fieldset>" +
		"<div id='wl-custom-wrap' style='display:none;'>" +
			"<div style='display:flex; align-items:center; gap:8px; padding:4px 16px;'>" +
				"<div class='full-width-slider' style='flex:1;'>" +
					"<label for='wl-custom-slider' class='ui-hidden-accessible'>" + OSApp.Language._( "Custom Adjustment" ) + "</label>" +
					"<input type='range' id='wl-custom-slider' min='1' max='250' value='100' data-highlight='true'>" +
				"</div>" +
				"<input type='number' id='wl-custom-val' min='1' max='250' value='100' style='width:75px; text-align:center;'>" +
				"<span>%</span>" +
			"</div>" +
		"</div>";

		if( OSApp.Supported.repeatedRunonce() ){
			if ( OSApp.StationQueue.isActive() !== -1 && OSApp.Firmware.checkOSVersion ( 2214 ) ) {
				list += "<hr class='section-divider'>";
				list += "<fieldset data-role='controlgroup' data-mini='true' id='queue-option' style='margin:0 0 20px 0;'>" +
						"<legend class='center'><b>" + OSApp.Language._("Scheduling Option") + "</b></legend>" +
						"<label for='qo-append'>" +
							"<input type='radio' name='qo-runonce' id='qo-append' value='0'>" +
							OSApp.Language._("Run After Others (Append)") +
						"</label>" +
						"<label for='qo-insert'>" +
							"<input type='radio' name='qo-runonce' id='qo-insert' value='1'>" +
							OSApp.Language._("Run Now and Pause Others (Insert to front)") +
						"</label>" +
						"<label for='qo-replace'>" +
							"<input type='radio' name='qo-runonce' id='qo-replace' value='2' checked='checked'>" +
							OSApp.Language._("Run Now and Cancel Others (Replace)") +
						"</label>" +
						"</fieldset>";
			}
		}

		list += "<a class='ui-btn ui-corner-all ui-shadow rsubmit' href='#'>" + OSApp.Language._( "Submit" ) + "</a>" +
			"<a class='ui-btn ui-btn-b ui-corner-all ui-shadow rreset' href='#'>" + OSApp.Language._( "Reset" ) + "</a>";

		page.find( ".ui-content" ).html( list ).enhanceWithin();

		if ( typeof OSApp.currentSession.controller.settings.rodur === "object" ) {
			var total = 0;

			for ( i = 0; i < OSApp.currentSession.controller.settings.rodur.length; i++ ) {
				total += OSApp.currentSession.controller.settings.rodur[ i ];
			}

			if ( total !== 0 ) {
				updateLastRun( OSApp.currentSession.controller.settings.rodur );
			}
		} else {
			OSApp.Storage.get( "runonce", function( data ) {
				data = data.runonce;
				if ( data ) {
					data = JSON.parse( data );
					updateLastRun( data );
				}
			} );
		}

		// 1. Add a change listener to save the selected value
		page.find( "input[name='qo-runonce']" ).on( "change", function() {
			var selectedValue = $( this ).val();
			OSApp.Storage.set( { "runOnceQO": selectedValue } );
		} );

		// 2. Retrieve the saved value and apply it when the page loads
		OSApp.Storage.get( "runOnceQO", function( data ) {
			// Check if we have a saved value (it defaults to "2" in the HTML)
			if ( data.runOnceQO && data.runOnceQO !== "2" ) {
				var radioButtons = page.find( "input[name='qo-runonce']" );

				radioButtons.filter( "[value='2']" ).prop( "checked", false );
				radioButtons.filter( "[value='" + data.runOnceQO + "']" ).prop( "checked", true );

				// Refresh the jQuery Mobile radio button widget to show the change
				try {
					radioButtons.checkboxradio( "refresh" );
				} catch (e) {
					console.warn("Could not refresh qo-runonce radio buttons: ", e);
				}
			}
		} );
		OSApp.Storage.get( [ "runOnceAdj", "runOnceAdjPct" ], function( data ) {
			var adj = data.runOnceAdj;
			if ( adj === "current" || adj === "custom" ) {
				page.find( "input[name='wl-runonce']" ).prop( "checked", false ).checkboxradio( "refresh" );
				page.find( "#wl-" + adj ).prop( "checked", true ).checkboxradio( "refresh" );
				if ( adj === "custom" ) {
					var pct = Math.min( 250, Math.max( 1, parseInt( data.runOnceAdjPct ) || 100 ) );
					page.find( "#wl-custom-slider" ).val( pct ).slider( "refresh" );
					page.find( "#wl-custom-val" ).val( pct );
					page.find( "#wl-custom-wrap" ).show();
				}
			}
		} );

		page.find( "#rprog" ).on( "change", function() {
			var prog = $( this ).val();
			if ( prog === "s" ) {
				resetRunonce();
				return;
			} else if ( prog === "t" ) {

				// Test all stations
				OSApp.UIDom.showDurationBox( {
					incrementalUpdate: false,
					seconds: 60,
					title: "Set Duration",
					callback: function( result ) {
						fillRunonce( Array.apply( null, Array( OSApp.currentSession.controller.stations.snames.length ) ).map( function() {return result;} ) );
					},
					maximum: 65535
				} );
				return;
			}
			if ( typeof rprogs[ prog ] === "undefined" ) {
				return;
			}

			if ( OSApp.Supported.repeatedRunonce() ) {
				fillRunonce( rprogs[ prog ], repeats[ prog ], intervals[ prog ] );
			} else {
				fillRunonce( rprogs[ prog ] );
			}
		} );

		page.find( ".rsubmit" ).on( "click", OSApp.Stations.submitRunonce );
		page.find( ".rreset" ).on( "click", function() {
			resetRunonce();
			page.find( "input[name='wl-runonce']" ).prop( "checked", false ).checkboxradio( "refresh" );
			page.find( "#wl-none" ).prop( "checked", true ).checkboxradio( "refresh" );
			page.find( "#wl-custom-wrap" ).hide();
			page.find( "#wl-custom-slider" ).val( 100 ).slider( "refresh" );
			page.find( "#wl-custom-val" ).val( 100 );
			OSApp.Storage.set( { "runOnceAdj": "none", "runOnceAdjPct": "100" } );
			return false;
		} );

		page.find( "input[name='wl-runonce']" ).on( "change", function() {
			page.find( "#wl-custom-wrap" ).toggle( $( this ).val() === "custom" );
			OSApp.Storage.set( { "runOnceAdj": $( this ).val() } );
		} );

		page.find( "#wl-custom-slider" ).on( "input change slide", function( event, ui ) {
			page.find( "#wl-custom-val" ).val( ui && ui.value != null ? ui.value : this.value );
		} ).on( "slidestop", function() {
			page.find( "#wl-custom-val" ).val( this.value );
			OSApp.Storage.set( { "runOnceAdjPct": String( this.value ) } );
		} );

		page.find( "#wl-custom-val" ).on( "input change", function() {
			var v = Math.min( 250, Math.max( 1, Math.round( parseFloat( this.value ) ) || 100 ) );
			$( this ).val( v );
			page.find( "#wl-custom-slider" ).val( v ).slider( "refresh" );
			OSApp.Storage.set( { "runOnceAdjPct": String( v ) } );
		} );

		page.find( "[id^='zone-']" ).on( "click", function() {
			var dur = $( this ),
				name = page.find( "label[for='" + dur.attr( "id" ) + "']" ).text().slice( 0, -1 );

			OSApp.UIDom.showDurationBox( {
				seconds: dur.val(),
				title: name,
				callback: function( result ) {
					dur.val( result );
					dur.text( OSApp.Dates.getDurationText( result ) );
					if ( result > 0 ) {
						dur.addClass( "green" );
					} else {
						dur.removeClass( "green" );
					}
				},
				maximum: 65535,
				showSun: OSApp.Firmware.checkOSVersion( 214 ) ? true : false
			} );

			return false;
		} );

		// Handle interval duration input
		page.find( "#interval-runonce" ).on( "click", function() {
			var dur = $( this ),
				name = page.find( "label[for='" + dur.attr( "id" ) + "']" ).text();
			OSApp.UIDom.showDurationBox( {
				seconds: dur.val(),
				title: name,
				callback: function( result ) {
					dur.val( result );
					dur.text( OSApp.Dates.dhms2str( OSApp.Dates.sec2dhms( result ) ) );
				},
				maximum: 86340,
				granularity: 1,
				preventCompression: true
			} );
		} );

		// Handle repeat count button
		page.find( "[id^='repeat-']" ).on( "click", function() {
			var dur = $( this ),
				name = page.find( "label[for='" + dur.attr( "id" ) + "']" ).text();
			OSApp.UIDom.showSingleDurationInput( {
				data: dur.val(),
				title: name,
				label: OSApp.Language._( "Repeat Count" ),
				callback: function( result ) {
					dur.val( result ).text( result );
				},
				maximum: 1440
			} );
		} );

		OSApp.UIDom.changeHeader( {
			title: OSApp.Language._( "Run-Once" ),
			leftBtn: {
				icon: "carat-l",
				text: OSApp.Language._( "Back" ),
				class: "ui-toolbar-back-btn",
				on: OSApp.UIDom.goBack
			},
			rightBtn: {
				icon: "check",
				text: OSApp.Language._( "Submit" ),
				on: OSApp.Stations.submitRunonce
			}
		} );

		$( "#runonce" ).remove();
		$.mobile.pageContainer.append( page );
	}

	return begin();
};

OSApp.Programs.displayPagePreviewPrograms = function() {
	// Preview functions
	var page = $(`
		<div data-role="page" id="preview">
			<div class="ui-content" role="main">
				<div id="preview_header" class="input_with_buttons">
					<button class="preview-minus ui-btn ui-btn-icon-notext ui-icon-carat-l btn-no-border"></button>
					<input class="center" type="date" name="preview_date" id="preview_date">
					<button class="preview-plus ui-btn ui-btn-icon-notext ui-icon-carat-r btn-no-border"></button>
				</div>
				<p id="preview-sensor-adjustment-warning" class="sensor-hw-missing center hidden"></p>
				<p id="preview-queue-warning" class="sensor-hw-missing center hidden"></p>
				<div id="timeline"></div>
				<div data-role="controlgroup" data-type="horizontal" id="timeline-navigation">
					<a class="ui-btn ui-corner-all ui-icon-plus ui-btn-icon-notext btn-no-border" title="${OSApp.Language._("Zoom in")}"></a>
					<a class="ui-btn ui-corner-all ui-icon-minus ui-btn-icon-notext btn-no-border" title="${OSApp.Language._("Zoom out")}"></a>
					<a class="ui-btn ui-corner-all ui-icon-carat-l ui-btn-icon-notext btn-no-border" title="${OSApp.Language._("Move left")}"></a>
					<a class="ui-btn ui-corner-all ui-icon-carat-r ui-btn-icon-notext btn-no-border" title="${OSApp.Language._("Move right")}"></a>
				</div>
			</div>
		</div>
	`),
		placeholder = page.find( "#timeline" ),
		navi = page.find( "#timeline-navigation" ),
		nextID = 0,
		adjustmentRequest = null,
		adjustmentState = "ready",
		sensorAdjustmentUnavailable = false,
		timeline = null,
		timelineResize = null,
		touchDetails = null,
		previewData, previewGroups, processPrograms, checkMatch, checkMatch183, checkMatch21, checkDayMatch, checkMatch216, runSched, runSched216,
		timeToText, changeday, render, date, day, now, is21, is211, is216;

	function destroyTimeline() {
		if ( touchDetails ) { touchDetails.destroy(); touchDetails = null; }
		$.mobile.window.off( ".programPreview" );
		timelineResize = null;
		placeholder.off( ".programPreview" );
		navi.find( "a" ).off( ".programPreview" );

		if ( timeline ) {
			timeline.destroy();
			timeline = null;
		}
	}

	function toUtf8Bytes( value ) {
		var bytes = [];
		for ( var i = 0; i < value.length; i++ ) {
			var codePoint = value.charCodeAt( i );
			if ( codePoint >= 0xD800 && codePoint <= 0xDBFF && i + 1 < value.length ) {
				var low = value.charCodeAt( i + 1 );
				if ( low >= 0xDC00 && low <= 0xDFFF ) {
					codePoint = 0x10000 + ( ( codePoint - 0xD800 ) << 10 ) + low - 0xDC00;
					i++;
				}
			}

			if ( codePoint <= 0x7F ) {
				bytes.push( codePoint );
			} else if ( codePoint <= 0x7FF ) {
				bytes.push( 0xC0 | ( codePoint >> 6 ), 0x80 | ( codePoint & 0x3F ) );
			} else if ( codePoint <= 0xFFFF ) {
				bytes.push( 0xE0 | ( codePoint >> 12 ), 0x80 | ( ( codePoint >> 6 ) & 0x3F ), 0x80 | ( codePoint & 0x3F ) );
			} else {
				bytes.push( 0xF0 | ( codePoint >> 18 ), 0x80 | ( ( codePoint >> 12 ) & 0x3F ),
					0x80 | ( ( codePoint >> 6 ) & 0x3F ), 0x80 | ( codePoint & 0x3F ) );
			}
		}
		return bytes;
	}

	function compareStationNames( a, b ) {
		var aBytes = a.utf8 || ( a.utf8 = toUtf8Bytes( a.name ) ),
			bBytes = b.utf8 || ( b.utf8 = toUtf8Bytes( b.name ) ),
			length = Math.min( aBytes.length, bBytes.length );
		for ( var i = 0; i < length; i++ ) {
			if ( aBytes[ i ] !== bBytes[ i ] ) {
				return aBytes[ i ] - bBytes[ i ];
			}
		}
		return aBytes.length - bBytes.length;
	}

	page.find( "#preview_date" ).on( "change", function() {
		date = this.value.split( "-" );
		day = new Date( date[ 0 ], date[ 1 ] - 1, date[ 2 ] );
		render();
	} );

	page.one( "pagebeforeshow", function() {
		OSApp.UIDom.holdButton( page.find( ".preview-plus" ), function() {
			changeday( 1 );
		} );

		OSApp.UIDom.holdButton( page.find( ".preview-minus" ), function() {
			changeday( -1 );
		} );
	} );

	page.on( {
		pagehide: function() {
			adjustmentRequest = null;
			destroyTimeline();
			page.detach();
		},
		pageshow: function() {
			if ( OSApp.Supported.sensors() ) {
				var controller = OSApp.currentSession.controller,
					request = OSApp.Firmware.sendToOS( "/jpa?pw=", "json" ),
					loadError = null;

				OSApp.Programs.clearProgramAdjustmentData( controller );
				adjustmentState = "loading";
				adjustmentRequest = request;
				showAdjustmentStatus( OSApp.Language._( "Loading program adjustments…" ), "preview-adjustment-loading" );
				request.done( function( data ) {
					if ( adjustmentRequest === request && OSApp.currentSession.controller === controller && OSApp.Programs.isProgramAdjustmentDataValid( data, controller ) ) {
						OSApp.Programs.cacheProgramAdjustmentData( controller, data );
						adjustmentState = "ready";
					}
				} ).fail( function( error ) {
					loadError = error;
				} ).always( function() {
					if ( adjustmentRequest !== request || OSApp.currentSession.controller !== controller ) {
						return;
					}
					adjustmentRequest = null;
					if ( adjustmentState !== "ready" ) {
						adjustmentState = "failed";
						if ( !loadError || loadError.status !== 401 ) {
							OSApp.Errors.showError( OSApp.Language._( "Unable to load program adjustments. Try again." ) );
						}
					}
					render();
				} );
			} else {
				adjustmentState = "ready";
				render();
			}
		}
	} );

	function gen_station_runorder( runcount, nstations, prog ) {
		let order = new Array( nstations );
		for ( let i = 0; i < nstations; i++ ) {
			order[ i ] = i;	// initialize
		}
		if ( !OSApp.Firmware.checkOSVersion( 2211 ) ) { // only firmware 2.2.1(1) supports runorder
			return order;
		}
		let pname = prog[ 5 ]; // program name
		let len = pname.length;
		if ( len >= 2 && pname[ len - 2 ] === '>' ) {
			let anno = pname[ len - 1 ];
			switch ( anno ) {
				case 'I':
				case 'a':
				case 'A':
					{
						if ( anno === 'I' || ( anno === 'a' && runcount % 2 == 0 ) || ( anno === 'A' && runcount % 2 == 1 ) ) {
							for ( let i = 0; i < nstations; i++ ) {
								order[ i ] = nstations - 1 - i;
							}
						}
					}
					break;

				case 'n':
				case 'N':
				case 't':
				case 'T':
					{
						let snames = OSApp.currentSession.controller.stations.snames;
						if ( anno === 'n' || ( anno === 't' && runcount % 2 == 1 ) || ( anno === 'T' && runcount % 2 == 0 ) ) {
							order = snames.map((name, index) => ({ name, index })) // Store names with their original indices
							.sort(compareStationNames) // Match firmware strcmp ordering (ascending)
							.map(item => item.index); // Extract the indices
						} else {
							order = snames.map((name, index) => ({ name, index })) // Store names with their original indices
							.sort((a, b) => compareStationNames(b, a)) // Match firmware strcmp ordering (descending)
							.map(item => item.index); // Extract the indices
						}
					}
					break;

				case 'r':
				case 'R':
					{
						order = Array.from({ length: nstations }, (_, i) => i);
						for (let i = order.length - 1; i > 0; i--) {
							let j = Math.floor(Math.random() * (i + 1)); // Random index from 0 to i
							[order[i], order[j]] = [order[j], order[i]]; // Swap elements
						}
					}
					break;
			}
		}
		return order;
	}

	processPrograms = function( month, day, year ) {
		previewData = [];
		previewGroups = [];
		sensorAdjustmentUnavailable = false;
		var devday = Math.floor( OSApp.currentSession.controller.settings.devt / ( 60 * 60 * 24 ) ),
			simminutes = 0,
			simt = Date.UTC( year, month - 1, day, 0, 0, 0, 0 ),
			simday = ( simt / 1000 / 3600 / 24 ) >> 0,
			nstations = OSApp.currentSession.controller.settings.nbrd * 8,
			startArray = new Array( nstations ),
			programArray = new Array( nstations ),
			endArray = new Array( nstations ),
			plArray = new Array( nstations ),

			// Runtime queue for FW 2.1.6+
			rtQueue = [],

			// Station qid for FW 2.1.6+
			qidArray = new Array( nstations ),
			lastStopTime = 0,
			lastSeqStopTime = 0,
			lastSeqStopTimes = new Array( OSApp.Constants.options.NUM_SEQ_GROUPS ), // Use this array if seq group is available
			busy, matchFound, prog, sid, qid, d, q, sqi, bid, bid2, s, s2,
			cyclePreview = OSApp.CycleSoak.supported() ? OSApp.CycleSoak.createPreview( {
				capacity: OSApp.currentSession.controller.stations.qmax,
				delay: OSApp.currentSession.controller.options.sdt,
				remote: !!OSApp.currentSession.controller.options.re,
				policy: OSApp.CycleSoak.policy,
				masters: OSApp.CycleSoak.masters,
				minimum: function( station ) {
					var count = OSApp.Bundles.getEligibleMembers( OSApp.Bundles.getMembers( station ), station ).length;
					return count ? OSApp.Bundles.minimumDuration( count ) : 0;
				}
			}, function( segment ) {
				pushMasterPreviews( segment.sid, segment.st, segment.st + segment.dur );
				timeToText( segment.sid, segment.st, segment.pid, segment.st + segment.dur, simt );
			} ) : null;

		for ( sid = 0; sid < nstations; sid++ ) {
			startArray[ sid ] = -1;
			programArray[ sid ] = 0;
			endArray[ sid ] = 0;
			plArray[ sid ] = 0;
			qidArray[ sid ] = 0xFF;
		}
		for ( d = 0; d < OSApp.Constants.options.NUM_SEQ_GROUPS; d++ ) { lastSeqStopTimes[ d ] = 0; }

		do {
			if ( cyclePreview ) { cyclePreview.advance( simminutes * 60 - 1 ); }
			busy = 0;
			matchFound = 0;
			for ( var pid = 0; pid < OSApp.currentSession.controller.programs.pd.length; pid++ ) {
				prog = OSApp.currentSession.controller.programs.pd[ pid ];
				let runcount = checkMatch( prog, simminutes, simt, simday, devday );
				if ( runcount > 0 ) {
					var cycleRequests = [];
					let station_order = gen_station_runorder(runcount, nstations, prog);

					// prepare watering level
					let wl = 100;
					let uwt = OSApp.currentSession.controller.options.uwt;
					let consettings = OSApp.currentSession.controller.settings;
					let wto = consettings.wto;
					let wls = consettings.wls;
					let wtrestr = consettings.wtrestr;
					let progtype = ( ( prog[ 0 ] >> 4 ) & 0x03 );
					let intervalday = prog[ 2 ];
					if ( prog[ 0 ] & 0x02 ) { // Program's Use Weather bit is on
						if ( simday === devday ) { // if previewing today
							if ( wtrestr > 0 ) wl = 0; // weather restricted active
							else {
								wl = OSApp.currentSession.controller.options.wl;
								// if historical data is enabled
								if (wto?.mda === 100 && progtype == OSApp.Constants.options.PROGRAM_TYPE_INTERVAL && wls?.length > 0) {
									// Use interval length unless longer than available data
									if (intervalday-1 < wls.length){
										wl = wls[intervalday-1];
									} else {
										wl = wls[wls.length-1];
									}
								}
							}
						} else { // previewing other days
							// use 100% for Zimmerman or ETo, and today's wl otherwise
							wl = ( ( uwt == 1 ) || ( uwt == 3 ) ) ? 100 : OSApp.currentSession.controller.options.wl;
						}
					}

					for ( let oi = 0; oi < nstations; oi++ ) {
						let sid = station_order[oi];
						bid = sid >> 3;
						s = sid % 8;

						// Skip master station
						if ( OSApp.Stations.isMaster( sid ) ) {
							continue;
						}

						if ( is21 ) {

							// Skip disabled stations
							if ( OSApp.currentSession.controller.stations.stn_dis[ bid ] & ( 1 << s ) ) {
								continue;
							}

							// Skip if water time is zero, or station is already scheduled
							if ( prog[ 4 ][ sid ] && endArray[ sid ] === 0 ) {
								let cachedJpa = OSApp.currentSession.controller.jpaData;
								let adjustment = cachedJpa && cachedJpa[ pid ] && simday === devday ? cachedJpa[ pid ] : null;
								let sensorFactor = adjustment ? adjustment.sa : 1;
								if ( adjustment && OSApp.Programs.getSensorAdjustmentAvailability( prog ).unavailable ) {
									sensorAdjustmentUnavailable = true;
									sensorFactor = 1;
								}
								let weatherPercent = adjustment ? Math.round( adjustment.wa * 100 ) : wl;
								weatherPercent = Number.isFinite( weatherPercent ) ?
									Math.min( 250, Math.max( 0, weatherPercent ) ) : 100;
								let waterTime = Math.floor(
									OSApp.Stations.getStationDuration( prog[ 4 ][ sid ], simt ) *
									weatherPercent / 100 * sensorFactor
								);
								let maxRuntime = Number( OSApp.currentSession.controller.jpaMaxRuntime );
								if ( Number.isFinite( maxRuntime ) && maxRuntime > 0 ) {
									waterTime = Math.min( waterTime, Math.floor( maxRuntime ) );
								}
								if ( weatherPercent < 20 && waterTime < 10 ) {
									waterTime = 0;
								}

								// After weather scaling, we maybe getting 0 water time
								if ( waterTime > 0 ) {
									if ( cyclePreview ) {
										cycleRequests.push( { sid: sid, pid: pid + 1, dur: waterTime,
											gid: OSApp.currentSession.controller.stations.stn_grp[ sid ] } );
									} else if ( is216 ) {
										if ( rtQueue.length < nstations ) {

											// Check if there is space in the queue (queue is as large as number of stations)
											rtQueue.push( {
												st: -1,
												dur: waterTime,
												sid: sid,
												pid: pid + 1,
												gid: OSApp.currentSession.controller.stations.stn_grp ? OSApp.currentSession.controller.stations.stn_grp[ sid ] : -1,
												pl: 1
											} );
										}
									} else {
										endArray[ sid ] = waterTime;
										programArray[ sid ] = pid + 1;
									}
									matchFound = 1;
								}
							}
						} else { // If !is21
							if ( prog[ 7 + bid ] & ( 1 << s ) ) {
								endArray[ sid ] = prog[ 6 ] * OSApp.currentSession.controller.options.wl / 100 >> 0;
								programArray[ sid ] = pid + 1;
								matchFound = 1;
							}
						}
					}
					if ( cyclePreview ) { cyclePreview.admit( cycleRequests, simminutes * 60 ); }
				}
			}
			if ( cyclePreview ) {
				cyclePreview.advance( simminutes * 60 );
				simminutes++;
				continue;
			}
			if ( matchFound ) {
				var acctime = simminutes * 60,
					seqAcctime = acctime,
					seqAcctimes = new Array( OSApp.Constants.options.NUM_SEQ_GROUPS );

				if ( is211 ) {
					if ( lastSeqStopTime > acctime ) {
						seqAcctime = lastSeqStopTime + OSApp.currentSession.controller.options.sdt;
					}

					for ( d = 0; d < OSApp.Constants.options.NUM_SEQ_GROUPS; d++ ) {
						seqAcctimes[ d ] = acctime;
						if ( lastSeqStopTimes[ d ] > acctime ) {
							seqAcctimes[ d ] = lastSeqStopTimes[ d ] + OSApp.currentSession.controller.options.sdt;
						}
					}

					if ( is216 ) {

						// Schedule all stations
						for ( qid = 0; qid < rtQueue.length; qid++ ) {
							q = rtQueue[ qid ];

							// Check if already scheduled or water time is zero
							if ( q.st >= 0 || q.dur === 0 ) {
								continue;
							}
							sid = q.sid;
							bid2 = sid >> 3;
							s2 = sid & 0x07;
							if ( q.gid === -1 ) { // Group id is not available
								if ( OSApp.currentSession.controller.stations.stn_seq[ bid2 ] & ( 1 << s2 ) ) {
									q.st = seqAcctime;
									seqAcctime += q.dur;
									seqAcctime += OSApp.currentSession.controller.options.sdt;
								} else {
									q.st = acctime;
									acctime++;
								}
							} else { // Group id is available
								if ( q.gid !== OSApp.Constants.options.PARALLEL_GID_VALUE ) { // This is a sequential station
									q.st = seqAcctimes[ q.gid ];
									seqAcctimes[ q.gid ] += q.dur;
									seqAcctimes[ q.gid ] += OSApp.currentSession.controller.options.sdt;
								} else { // This is a parallel station
									q.st = acctime;
									acctime++;
								}

							}
							busy = 1;
						}
					} else { // !is216
						for ( sid = 0; sid < nstations; sid++ ) {
							bid2 = sid >> 3;
							s2 = sid & 0x07;
							if ( endArray[ sid ] === 0 || startArray[ sid ] >= 0 ) {
								continue;
							}
							if ( OSApp.currentSession.controller.stations.stn_seq[ bid2 ] & ( 1 << s2 ) ) {
								startArray[ sid ] = seqAcctime;seqAcctime += endArray[ sid ];
								endArray[ sid ] = seqAcctime;seqAcctime += OSApp.currentSession.controller.options.sdt;
								plArray[ sid ] = 1;
							} else {
								startArray[ sid ] = acctime;
								endArray[ sid ] = acctime + endArray[ sid ];
								plArray[ sid ] = 1;
							}
							busy = 1;
						}
					}
				} else { // !is21
					if ( is21 && OSApp.currentSession.controller.options.seq ) {
						if ( lastStopTime > acctime ) {
							acctime = lastStopTime + OSApp.currentSession.controller.options.sdt;
						}
					}
					if ( OSApp.currentSession.controller.options.seq ) {
						for ( sid = 0; sid < OSApp.currentSession.controller.settings.nbrd * 8; sid++ ) {
							if ( endArray[ sid ] === 0 || programArray[ sid ] === 0 ) {
								continue;
							}
							startArray[ sid ] = acctime;acctime += endArray[ sid ];
							endArray[ sid ] = acctime;acctime += OSApp.currentSession.controller.options.sdt;
							busy = 1;
						}
					} else {
						for ( sid = 0; sid < OSApp.currentSession.controller.settings.nbrd * 8; sid++ ) {
							if ( endArray[ sid ] === 0 || programArray[ sid ] === 0 ) {
								continue;
							}
							startArray[ sid ] = acctime;
							endArray[ sid ] = acctime + endArray[ sid ];
							busy = 1;
						}
					}
				} // End of !is21
			}
			if ( is216 ) {

				// Go through queue and assign queue elements to stations
				for ( qid = 0; qid < rtQueue.length; qid++ ) {
					q = rtQueue[ qid ];
					sid = q.sid;
					sqi = qidArray[ sid ];
					if ( sqi < 255 && rtQueue[ sqi ].st < q.st ) {
						continue;
					}
					qidArray[ sid ] = qid;
				}

				// Next, go through stations and calculate the schedules
				runSched216( simminutes * 60, rtQueue, qidArray, simt );

				// Progress 1 minute
				simminutes++;

				// Go through stations and remove jobs that have been done
				for ( sid = 0; sid < OSApp.currentSession.controller.settings.nbrd * 8; sid++ ) {
					sqi = qidArray[ sid ];
					if ( sqi === 255 ) {
						continue;
					}
					q = rtQueue[ sqi ];
					if ( q.st >= 0 && simminutes * 60 >= q.st + q.dur ) {

						// Remove element at index sqi
						var nqueue = rtQueue.length;

						if ( sqi < nqueue - 1 ) {

							// Copy last element to overwrite
							rtQueue[ sqi ] = rtQueue[ nqueue - 1 ];

							// Fix queue index if necessary
							if ( qidArray[ rtQueue[ sqi ].sid ] === nqueue - 1 ) {
								qidArray[ rtQueue[ sqi ].sid ] = sqi;
							}
						}
						rtQueue.pop();
						qidArray[ sid ] = 0xFF;
					}
				}

				// Lastly, calculate lastSeqStopTime
				lastSeqStopTime = 0;
				for ( d = 0; d < OSApp.Constants.options.NUM_SEQ_GROUPS; d++ ) { lastSeqStopTime[ d ] = 0; }
				for ( qid = 0; qid < rtQueue.length; qid++ ) {
					q = rtQueue[ qid ];
					sid = q.sid;
					bid2 = sid >> 3;
					s2 = sid & 0x07;
					var sst = q.st + q.dur;
					if ( q.gid === -1 ) { // Group id is not available
						if ( OSApp.currentSession.controller.stations.stn_seq[ bid2 ] & ( 1 << s2 ) ) {
							if ( sst > lastSeqStopTime ) {
								lastSeqStopTime = sst;
							}
						}
					} else { // Group id is available
						if ( q.gid !== OSApp.Constants.options.PARALLEL_GID_VALUE ) {
							if ( sst > lastSeqStopTimes[ q.gid ] ) {
								lastSeqStopTimes[ q.gid ] = sst;
							}
						}
					}
				}
			} else { // If !is216

				// Handle firmwares prior to 2.1.6
				if ( busy ) {
					if ( is211 ) {
						lastSeqStopTime = runSched( simminutes * 60, startArray, programArray, endArray, plArray, simt );
						simminutes++;
						for ( sid = 0; sid < OSApp.currentSession.controller.settings.nbrd * 8; sid++ ) {
							if ( programArray[ sid ] > 0 && simminutes * 60 >= endArray[ sid ] ) {
								startArray[ sid ] = -1;programArray[ sid ] = 0;endArray[ sid ] = 0;plArray[ sid ] = 0;
							}
						}
					} else if ( is21 ) {
						lastStopTime = runSched( simminutes * 60, startArray, programArray, endArray, plArray, simt );
						simminutes++;
						for ( sid = 0; sid < OSApp.currentSession.controller.settings.nbrd * 8; sid++ ) {
							startArray[ sid ] = -1;programArray[ sid ] = 0;endArray[ sid ] = 0;
						}
					} else {
						var endminutes = runSched( simminutes * 60, startArray, programArray, endArray, plArray, simt ) / 60 >> 0;
						if ( OSApp.currentSession.controller.options.seq && simminutes !== endminutes ) {
							simminutes = endminutes;
						} else {
							simminutes++;
						}
						for ( sid = 0; sid < OSApp.currentSession.controller.settings.nbrd * 8; sid++ ) {
							startArray[ sid ] = -1;programArray[ sid ] = 0;endArray[ sid ] = 0;
						}
					}
				} else {
					simminutes++;
					if ( is211 ) {
						for ( sid = 0; sid < OSApp.currentSession.controller.settings.nbrd * 8; sid++ ) {
							if ( programArray[ sid ] > 0 && simminutes * 60 >= endArray[ sid ] ) {
								startArray[ sid ] = -1;programArray[ sid ] = 0;endArray[ sid ] = 0;plArray[ sid ] = 0;
							}
						}
					}
				}
			}
		} while ( simminutes < 24 * 60 );
		if ( cyclePreview ) {
			cyclePreview.advance( Number.MAX_SAFE_INTEGER );
		}
		page.find( "#preview-queue-warning" ).toggleClass( "hidden", !cyclePreview || !cyclePreview.rejections() )
			.text( OSApp.Language._( "Some program starts exceed the queue capacity and are not shown." ) );
	};

	// Push a preview entry per active master that this station is bound to.
	// Covers all four masters (mas, mas2, mas3, mas4); silently skips any
	// that aren't enabled or whose masop bitmap doesn't include sid.
	var pushMasterPreviews = function( sid, startTs, endTs ) {
		var masters = [
			{ num: 1, mas: "mas", mton: "mton", mtof: "mtof", mop: "masop" },
			{ num: 2, mas: "mas2", mton: "mton2", mtof: "mtof2", mop: "masop2" },
			{ num: 3, mas: "mas3", mton: "mton3", mtof: "mtof3", mop: "masop3" },
			{ num: 4, mas: "mas4", mton: "mton4", mtof: "mtof4", mop: "masop4" }
		];
		var opts = OSApp.currentSession.controller.options,
			stations = OSApp.currentSession.controller.stations;
		masters.forEach( function( m ) {
			if ( typeof opts[ m.mas ] === "undefined" || opts[ m.mas ] <= 0 ) { return; }
			var mop = stations[ m.mop ];
			var owners = [ sid ].concat( OSApp.CycleSoak.supported() ?
				OSApp.Bundles.getEligibleMembers( OSApp.Bundles.getMembers( sid ), sid ) : [] );
			if ( !mop || !owners.some( function( member ) { return mop[ member >> 3 ] & ( 1 << ( member & 7 ) ); } ) ) { return; }
			if ( endTs + opts[ m.mtof ] < startTs + opts[ m.mton ] ) { return; }
			var groupName = OSApp.Language._( "Master" ) + ( m.num === 1 ? "" : " " + m.num );
			previewData.push( {
				"start": startTs + opts[ m.mton ],
				"end": endTs + opts[ m.mtof ],
				"content": "",
				"className": "master",
				"group": groupName
			} );
			if ( !previewGroups.some( function( g ) { return g.id === groupName; } ) ) {
				previewGroups.push( {
					"id": groupName,
					"content": groupName
				} );
			}
		} );
	};

	runSched216 = function( simseconds, rtQueue, qidArray, simt ) {
		for ( var sid = 0; sid < OSApp.currentSession.controller.settings.nbrd * 8; sid++ ) {
			var sqi = qidArray[ sid ];
			if ( sqi === 255 ) {
				continue;
			}
			var q = rtQueue[ sqi ];
			if ( q.pl ) {

				// If this one hasn't been plotted
				if ( !OSApp.Stations.isMaster( sid ) ) {
					pushMasterPreviews( sid, q.st, q.st + q.dur );
				}
				timeToText( sid, q.st, q.pid, q.st + q.dur, simt );
				q.pl = 0;
			}
		}
	};

	runSched = function( simseconds, startArray, programArray, endArray, plArray, simt ) {
		var endtime = simseconds;
		for ( var sid = 0; sid < OSApp.currentSession.controller.settings.nbrd * 8; sid++ ) {
			if ( programArray[ sid ] ) {
				if ( is211 ) {
					if ( plArray[ sid ] ) {
						if ( !OSApp.Stations.isMaster( sid ) ) {
							pushMasterPreviews( sid, startArray[ sid ], endArray[ sid ] );
						}

						timeToText( sid, startArray[ sid ], programArray[ sid ], endArray[ sid ], simt );
						plArray[ sid ] = 0;
						if ( OSApp.currentSession.controller.stations.stn_seq[ sid >> 3 ] & ( 1 << ( sid & 0x07 ) ) ) {
							endtime = ( endtime > endArray[ sid ] ) ? endtime : endArray[ sid ];
						}
					}
				} else {
					if ( OSApp.currentSession.controller.options.seq === 1 ) {
						if ( OSApp.Stations.isMaster( sid ) && ( OSApp.currentSession.controller.stations.masop[ sid >> 3 ] & ( 1 << ( sid % 8 ) ) ) ) {
							previewData.push( {
								"start": ( startArray[ sid ] + OSApp.currentSession.controller.options.mton ),
								"end": ( endArray[ sid ] + OSApp.currentSession.controller.options.mtof ),
								"content":"",
								"className":"master",
								"group": OSApp.Language._( "Master" ),
							} );
							if ( !previewGroups.some( group => group.id === OSApp.Language._( "Master" ) ) ) {
								previewGroups.push( {
									"id": OSApp.Language._( "Master" ),
									"content": OSApp.Language._( "Master" )
								} );
							}
						}
						timeToText( sid, startArray[ sid ], programArray[ sid ], endArray[ sid ], simt );
						endtime = endArray[ sid ];
					} else {
						timeToText( sid, simseconds, programArray[ sid ], endArray[ sid ], simt );
						if ( OSApp.Stations.isMaster( sid ) && ( OSApp.currentSession.controller.stations.masop[ sid >> 3 ] & ( 1 << ( sid % 8 ) ) ) ) {
							endtime = ( endtime > endArray[ sid ] ) ? endtime : endArray[ sid ];
						}
					}
				}
			}
		}
		if ( !is211 ) {
			if ( OSApp.currentSession.controller.options.seq === 0 && OSApp.currentSession.controller.options.mas > 0 ) {
				previewData.push( {
					"start": simseconds,
					"end": endtime,
					"content":"",
					"className":"master",
					"group": OSApp.Language._( "Master" ),
				} );
				if ( !previewGroups.some( group => group.id === OSApp.Language._( "Master" ) ) ) {
					previewGroups.push( {
						"id": OSApp.Language._( "Master" ),
						"content": OSApp.Language._( "Master" )
					} );
				}
			}
		}
		return endtime;
	};

	timeToText = function( sid, start, pid, end, simt ) {
		var className = "program-" + ( ( pid + 3 ) % 4 ),
			pname = "P" + pid,
			groupID = "station-" + sid,
			stationName = OSApp.Stations.getName( sid );

		if ( ( ( OSApp.currentSession.controller.settings.rd !== 0 ) &&
				( simt + start + ( OSApp.currentSession.controller.options.tz - 48 ) * 900 <= OSApp.currentSession.controller.settings.rdst * 1000 ) ||
				OSApp.currentSession.controller.options.urs === 1 && OSApp.currentSession.controller.settings.rs === 1 ) &&
			( typeof OSApp.currentSession.controller.stations.ignore_rain === "object" &&
				( OSApp.currentSession.controller.stations.ignore_rain[ ( sid / 8 ) >> 0 ] & ( 1 << ( sid % 8 ) ) ) === 0 ) ) {

			className = "delayed";
		}

		if ( OSApp.Firmware.checkOSVersion( 210 ) ) {
			pname = OSApp.currentSession.controller.programs.pd[ pid - 1 ][ 5 ];
		}

		previewData.push( {
			"start": start,
			"end": end,
			"className": className,
			"content": OSApp.Utils.htmlEscape( pname ),
			"pid": pid - 1,
			"group": groupID,
			"id": nextID
		} );
		if ( !previewGroups.some( group => group.id === groupID ) ) {
			previewGroups.push( {
				"id": groupID,
				"content": OSApp.Utils.htmlEscape( stationName )
			} );
		}
		nextID++;
	};

	checkMatch = function( prog, simminutes, simt, simday, devday ) {
		if ( is216 ) {
			return checkMatch216( prog, simminutes, simt, simday, devday );
		} else if ( is21 ) {
			return checkMatch21( prog, simminutes, simt, simday, devday );
		} else {
			return checkMatch183( prog, simminutes, simt, simday, devday );
		}
	};

	checkMatch183 = function( prog, simminutes, simt, simday, devday ) {
		if ( prog[ 0 ] === 0 ) {
			return 0;
		}
		if ( ( prog[ 1 ] & 0x80 ) && ( prog[ 2 ] > 1 ) ) {
			var dn = prog[ 2 ],
				drem = prog[ 1 ] & 0x7f;
			if ( ( simday % dn ) !== ( ( devday + drem ) % dn ) ) {
				return 0;
			}
		} else {
			var date = new Date( simt );
			var wd = ( date.getUTCDay() + 6 ) % 7;
			if ( ( prog[ 1 ] & ( 1 << wd ) ) === 0 ) {
				return 0;
			}
			var dt = date.getUTCDate();
			if ( ( prog[ 1 ] & 0x80 ) && ( prog[ 2 ] === 0 ) ) {
				if ( ( dt % 2 ) !== 0 ) {
					return 0;
				}
			}
			if ( ( prog[ 1 ] & 0x80 ) && ( prog[ 2 ] === 1 ) ) {
				if ( dt === 31 || ( dt === 29 && date.getUTCMonth() === 1 ) || ( dt % 2 ) !== 1 ) {
					return 0;
				}
			}
		}
		if ( simminutes < prog[ 3 ] || ( simminutes > prog[ 4 ] || ( OSApp.Firmware.isOSPi() && simminutes >= prog[ 4 ] ) ) ) {
			return 0;
		}
		if ( prog[ 5 ] === 0 ) {
			return 0;
		}
		if ( ( ( simminutes - prog[ 3 ] ) / prog[ 5 ] >> 0 ) * prog[ 5 ] === ( simminutes - prog[ 3 ] ) ) {
			return 1;
		}
		return 0;
	};

	checkDayMatch = function( prog, simt, simday, devday ) {
		var oddeven = ( prog[ 0 ] >> 2 ) & 0x03,
			type = ( prog[ 0 ] >> 4 ) & 0x03,
			date = new Date( simt );

		var dt = date.getUTCDate();
		var mt = date.getUTCMonth() + 1;
		var yr = date.getUTCFullYear();
		var dr = prog[ 6 ];
		if ( typeof dr === "object" ) { // Daterange is available
			if ( dr[ 0 ] ) { // Check date range if enabled
				var currdate = ( mt << 5 ) + dt;
				if ( dr[ 1 ] <= dr[ 2 ] ) {
					if ( currdate < dr[ 1 ] || currdate > dr[ 2 ] ) { return 0; }
				} else {
					if ( currdate > dr[ 2 ] && currdate < dr[ 1 ] ) { return 0; }
				}
			}
		}

		if ( type === 3 ) {

			// Interval program
			var dn = prog[ 2 ],
				drem = prog[ 1 ];

			if ( ( simday % dn ) !== ( ( devday + drem ) % dn ) ) {
				return 0;
			}
		} else if ( type === 2 ) {

			// Monthly program
			const day = prog[ 1 ] & 0b11111;
			if ( day === 0 ){
				if(!OSApp.Dates.isLastDayOfMonth(mt-1, yr, dt)){
					return 0;
				}
			} else if ( dt !== day ) {
				return 0;
			}
		} else if ( type === 1 ) {

			// Singlerun program
			const epochDays = simt / 86400000;
			if( (prog[1] << 8) + prog[2] != epochDays)
				return 0;

		}else if ( type === 0 ) {

			// Weekly program
			var wd = ( date.getUTCDay() + 6 ) % 7;
			if ( ( prog[ 1 ] & ( 1 << wd ) ) === 0 ) {
				return 0;
			}
		} else {
			return 0;
		}

		// Odd/Even restriction handling

		if ( oddeven === 2 ) {
			if ( ( dt % 2 ) !== 0 ) {
				return 0;
			}
		} else if ( oddeven === 1 ) {
			if ( dt === 31 || ( dt === 29 && date.getUTCMonth() === 1 ) || ( dt % 2 ) !== 1 ) {
				return 0;
			}
		}
		return 1;
	};

	checkMatch21 = function( prog, simminutes, simt, simday, devday ) {
		var en = prog[ 0 ] & 0x01,
			sttype = ( prog[ 0 ] >> 6 ) & 0x01,
			date = new Date( simt );

		if ( en === 0 ) {
			return 0;
		}

		if ( !checkDayMatch( prog, simt, simday, devday ) ) {
			return 0;
		}

		// Start time matching
		if ( sttype === 0 ) {

			// Repeating program
			var start = OSApp.Programs.getStartTime( prog[ 3 ][ 0 ], date ),
				repeat = prog[ 3 ][ 1 ],
				cycle = prog[ 3 ][ 2 ];

			if ( simminutes < start ) {
				return 0;
			}

			if ( repeat === 0 ) {

				// Single run program
				return ( simminutes === start ) ? 1 : 0;
			}

			if ( cycle === 0 ) {

				// If this is a multi-run, cycle time must be > 0
				return 0;
			}

			var c = Math.round( ( simminutes - start ) / cycle );
			if ( ( c * cycle === ( simminutes - start ) ) && ( c <= repeat ) ) {
				return 1;
			}
		} else {

			// Set start time program
			var sttimes = prog[ 3 ];
			for ( var i = 0; i < 4; i++ ) {

				if ( simminutes === OSApp.Programs.getStartTime( sttimes[ i ], date ) ) {
					return 1;
				}
			}
		}
		return 0;
	};

	checkMatch216 = function( prog, simminutes, simt, simday, devday ) {
		var en = prog[ 0 ] & 0x01,
			sttype = ( prog[ 0 ] >> 6 ) & 0x01,
			date = new Date( simt );

		if ( en === 0 ) {
			return 0;
		}

		var start = OSApp.Programs.getStartTime( prog[ 3 ][ 0 ], date ),
			repeat = prog[ 3 ][ 1 ],
			cycle = prog[ 3 ][ 2 ],
			c;

		// Check if simday matches the program start days
		if ( checkDayMatch( prog, simt, simday, devday ) ) {

			// Match the start time
			if ( sttype === 0 ) {

				// Repeating program
				if ( simminutes === start ) {
					return 1; // this is the first run
				}

				if ( simminutes > start && cycle ) {
					c = Math.round( ( simminutes - start ) / cycle );
					if ( ( c * cycle === ( simminutes - start ) ) && ( c <= repeat ) ) {
						return (c+1); // return run count
					}
				}

			} else {

				// Set start time program
				var sttimes = prog[ 3 ];
				for ( var i = 0; i < 4; i++ ) {

					if ( simminutes === OSApp.Programs.getStartTime( sttimes[ i ], date ) ) {
						return (i+1);  // return matches index + 1
					}
				}
				return 0;
			}
		}

		// To proceed, the program has to be repeating type,
		// and interval and repeat must be non-zero
		if ( sttype || !cycle ) {
			return 0;
		}

		// Check if the previous day is a program start day
		if ( checkDayMatch( prog, simt - 86400000, simday - 1, devday ) ) {

			// If so, check if a repeating program
			// has start times that fall on today
			c = Math.round( ( simminutes - start + 1440 ) / cycle );
			if ( ( c * cycle === ( simminutes - start + 1440 ) ) && ( c <= repeat ) ) {
				return (c+1); // return run count
			}
		}
		return 0;
	};

	function showAdjustmentStatus( message, className ) {
		page.find( "#preview-sensor-adjustment-warning" ).addClass( "hidden" );
		navi.hide();
		placeholder.empty().append(
			$( "<p class='center'></p>" ).addClass( className ).text( message )
		);
	}

	changeday = function( dir ) {
		day.setDate( day.getDate() + dir );

		var m = OSApp.Utils.pad( day.getMonth() + 1 ),
			d = OSApp.Utils.pad( day.getDate() ),
			y = day.getFullYear();

		date = [ y, m, d ];
		page.find( "#preview_date" ).val( date.join( "-" ) );
		render();
	};

	render = function() {
		destroyTimeline();

		if ( adjustmentState === "loading" ) {
			showAdjustmentStatus( OSApp.Language._( "Loading program adjustments…" ), "preview-adjustment-loading" );
			return;
		}
		if ( adjustmentState === "failed" ) {
			showAdjustmentStatus(
				OSApp.Language._( "Program preview is unavailable because sensor adjustments could not be loaded." ),
				"preview-adjustment-unavailable"
			);
			return;
		}
		processPrograms( date[ 1 ], date[ 2 ], date[ 0 ] );
		page.find( "#preview-sensor-adjustment-warning" )
			.text( OSApp.Language._( "Sensor adjustment is unavailable; using 100%." ) )
			.toggleClass( "hidden", !sensorAdjustmentUnavailable );

		navi.hide();

		if ( !previewData.length ) {
			page.find( "#timeline" ).html( "<p align='center'>" + OSApp.Language._( "No stations set to run on this day." ) + "</p>" );
			return;
		} else {
			page.find( "#timeline" ).html( "" );

		}

		previewData.sort( OSApp.Utils.sortByStation );

		var max = new Date( date[ 0 ], date[ 1 ] - 1, date[ 2 ], 24 );

		$.each( previewData, function() {
			if ( typeof this.id === "undefined" ) { this.id = nextID++; }
			var duration = this.end - this.start;
			var total = this.start + this.end;

			this.start = new Date( date[ 0 ], date[ 1 ] - 1, date[ 2 ], 0, 0, this.start );
			if ( total > 86400 ) {
				var extraDays = Math.floor( this.end / 86400 );

				this.end = new Date( date[ 0 ], date[ 1 ] - 1, parseInt( date[ 2 ] ) + extraDays, 0, 0, this.end % 86400 );
				max = max > this.end ? max : this.end;

			} else {
				this.end = new Date( date[ 0 ], date[ 1 ] - 1, date[ 2 ], 0, 0, this.end );
			}
			var startTime = OSApp.Dates.minutesToTime( this.start.getHours() * 60 + this.start.getMinutes(), this.start.getSeconds() );
			this.previewDetails = OSApp.Language._( "Start Time" ) + ": " + startTime + "\n" +
				OSApp.Language._( "Run Time" ) + ": " + OSApp.Dates.dhms2str( OSApp.Dates.sec2dhms( duration ) );
			this.title = OSApp.Utils.htmlEscape( this.previewDetails ).replace( /\n/g, "<br>" );
		} );

		// Sync time format with 24 hour option
		var format = {};
		if ( !OSApp.uiState.is24Hour ) {
			format = {
				"minorLabels": {
					"hour": "h:mm A",
					"minute": "h:mm A"
				}
			};
		} else {
			format = {
				"minorLabels": {
					"hour": "HH:mm",
					"minute": "HH:mm"
				}
			};
		}

		var options = {
				"width":  "100%",
				"editable": false,
				"margin": {"item": 10, "axis": 0},
				"min": new Date( date[ 0 ], date[ 1 ] - 1, date[ 2 ], 0 ),
				"max": max,
				"selectable": true,
				"showMajorLabels": false,
				"zoomMax": 1000 * 60 * 60 * 24,
				"zoomMin": 1000 * 60 * 60,
				"groupEditable": false,
				"format": format
			},
			currentTime = new Date( now );

		timeline = new vis.Timeline( placeholder[ 0 ], previewData, options );
		touchDetails = OSApp.Programs.bindPreviewTouchDetails( timeline, placeholder[ 0 ], previewData );
		timelineResize = function() {
			if ( timeline ) {
				timeline.redraw();
			}
		};

		currentTime.setMinutes( currentTime.getMinutes() + currentTime.getTimezoneOffset() );

		timeline.setCurrentTime( currentTime );
		timeline.setGroups( previewGroups );

		// When block clicked, open that program
		timeline.on( "select", function( data ) {
			if ( touchDetails && touchDetails.suppressesSelection( data.event ) ) { return; }
			if ( data.items.length > 0 ) {
				previewData.forEach( ( item ) => {
					if ( item.id === data.items[0] && typeof item.pid === "number" ) {
						OSApp.UIDom.changePage( "#programs", {
							"programToExpand": item.pid
						} );
					}
				} );

			}
		} );

		$.mobile.window.on( "resize.programPreview", timelineResize );

		if ( OSApp.currentDevice.isAndroid ) {
			navi.find( ".ui-icon-plus" ).on( "click.programPreview", function() {
				timeline.zoomIn( 0.4 );
				return false;
			} );
			navi.find( ".ui-icon-minus" ).on( "click.programPreview", function() {
				timeline.zoomOut( 0.4 );
				return false;
			} );
			navi.find( ".ui-icon-carat-l" ).on( "click.programPreview", function() {
				const times = timeline.getWindow();
				const difference = times.end - times.start;
				// Move center to 1/4 of the current visual window
				times.start.setTime( times.start.getTime() + (difference / 4) );
				timeline.moveTo( times.start );
				return false;
			} );
			navi.find( ".ui-icon-carat-r" ).on( "click.programPreview", function() {
				const times = timeline.getWindow();
				const difference = times.end - times.start;
				// Move center to 3/4 of the current visual window
				times.end.setTime( times.end.getTime() - (difference / 4) );
				timeline.moveTo( times.end );
				return false;
			} );

			navi.show();
		} else {
			navi.hide();
		}

		placeholder.on( "swiperight.programPreview swipeleft.programPreview", function( e ) {
			e.stopImmediatePropagation();
		} );

	};

	function begin() {
		is21 = OSApp.Firmware.checkOSVersion( 210 );
		is211 = OSApp.Firmware.checkOSVersion( 211 );
		is216 = OSApp.Firmware.checkOSVersion( 216 );

		if ( OSApp.currentSession.controller.settings.devt && page.find( "#preview_date" ).val() === "" ) {
			now = new Date( OSApp.currentSession.controller.settings.devt * 1000 );
			date = now.toISOString().slice( 0, 10 ).split( "-" );
			day = new Date( date[ 0 ], date[ 1 ] - 1, date[ 2 ] );
			page.find( "#preview_date" ).val( date.join( "-" ) );
		}

		OSApp.UIDom.changeHeader( {
			title: OSApp.Language._( "Program Preview" ),
			leftBtn: {
				icon: "carat-l",
				text: OSApp.Language._( "Back" ),
				class: "ui-toolbar-back-btn",
				on: OSApp.UIDom.goBack
			}
		} );

		$( "#preview" ).remove();
		$.mobile.pageContainer.append( page );
	}

	return begin();
};
// Translate program array into easier to use data
OSApp.Programs.readProgram = function( program ) {
	if ( OSApp.Firmware.checkOSVersion( 210 ) ) {
		return OSApp.Programs.readProgram21( program );
	} else {
		return OSApp.Programs.readProgram183( program );
	}
};

OSApp.Programs.readProgram183 = function( program ) {
	var days0 = program[ 1 ],
		days1 = program[ 2 ],
		even = false,
		odd = false,
		interval = false,
		days = "",
		stations = "",
		newdata = {};

	newdata.en = program[ 0 ];
	for ( var n = 0; n < OSApp.currentSession.controller.programs.nboards; n++ ) {
		var bits = program[ 7 + n ];
		for ( var s = 0; s < 8; s++ ) {
			stations += ( bits & ( 1 << s ) ) ? "1" : "0";
		}
	}
	newdata.stations = stations;
	newdata.duration = program[ 6 ];

	newdata.start = program[ 3 ];
	newdata.end = program[ 4 ];
	newdata.interval = program[ 5 ];

	if ( ( days0 & 0x80 ) && ( days1 > 1 ) ) {

		//This is an interval program
		days = [ days1, days0 & 0x7f ];
		interval = true;
	} else {

		//This is a weekly program
		for ( var d = 0; d < 7; d++ ) {
			if ( days0 & ( 1 << d ) ) {
				days += "1";
			} else {
				days += "0";
			}
		}
		if ( ( days0 & 0x80 ) && ( days1 === 0 ) ) {even = true;}
		if ( ( days0 & 0x80 ) && ( days1 === 1 ) ) {odd = true;}
	}

	newdata.days = days;
	newdata.is_even = even;
	newdata.is_odd = odd;
	newdata.type = interval ? OSApp.Constants.options.PROGRAM_TYPE_INTERVAL : OSApp.Constants.options.PROGRAM_TYPE_WEEKLY;

	return newdata;
};

// Read program for OpenSprinkler 2.1+
OSApp.Programs.readProgram21 = function( program ) {
	var days0 = program[ 1 ],
		days1 = program[ 2 ],
		restrict = ( ( program[ 0 ] >> 2 ) & 0x03 ),
		type = ( ( program[ 0 ] >> 4 ) & 0x03 ),
		startType = ( ( program[ 0 ] >> 6 ) & 0x01 ),
		days = "",
		newdata = {
			repeat: 0,
			interval: 0
		};

	newdata.en = ( program[ 0 ] >> 0 ) & 1;
	newdata.weather = ( program[ 0 ] >> 1 ) & 1;
	newdata.is_even = ( restrict === 2 ) ? true : false;
	newdata.is_odd = ( restrict === 1 ) ? true : false;
	newdata.stations = program[ 4 ];
	newdata.name = program[ 5 ];
	newdata.type = type;

	if ( startType === 0 ) {
		newdata.start = program[ 3 ][ 0 ];
		newdata.repeat = program[ 3 ][ 1 ];
		newdata.interval = program[ 3 ][ 2 ];
	} else if ( startType === 1 ) {
		newdata.start = program[ 3 ];
	}

	if ( type === OSApp.Constants.options.PROGRAM_TYPE_INTERVAL ) {

		//This is an interval program
		days = [ days1, days0 ];
	} else if ( type === OSApp.Constants.options.PROGRAM_TYPE_WEEKLY ) {

		//This is a weekly program
		for ( var d = 0; d < 7; d++ ) {
			if ( days0 & ( 1 << d ) ) {
				days += "1";
			} else {
				days += "0";
			}
		}
	} else if ( type === OSApp.Constants.options.PROGRAM_TYPE_SINGLERUN ) {

		//This is a single run program
		days = [ (days0 << 8) + days1, 0 ];
	} else if ( type === OSApp.Constants.options.PROGRAM_TYPE_MONTHLY ) {

		//This is a monthly program
		days = [ days0, days1 ];
	}

	newdata.days = days;

	return newdata;
};

// FYI this duplicates the function name Stations.getStartTime =/
OSApp.Programs.getStartTime = function( time, date ) {
	var offset = time & 0x7ff,
		type = 0,
		times = OSApp.Weather.getSunTimes( date );

	if ( time < 0 ) {
		return time;
	}

	if ( ( time >> 13 ) & 1 ) {
		type = 1;
	} else if ( !( time >> 14 ) & 1 ) {
		return time;
	}

	if ( ( time >> 12 ) & 1 ) {
		offset = -offset;
	}

	time = times[ type ];
	time += offset;

	if ( time < 0 ) {
		time = 0;
	} else if ( time > 1440 ) {
		time = 1440;
	}

	return time;
};

OSApp.Programs.readStartTime = function( time ) {
	var offset = time & 0x7ff,
		type = OSApp.Language._( "Sunrise" );

	if ( ( time >> 13 ) & 1 ) {
		type = OSApp.Language._( "Sunset" );
	} else if ( !( time >> 14 ) & 1 ) {
		return OSApp.Dates.minutesToTime( time );
	}

	if ( ( time >> 12 ) & 1 ) {
		offset = -offset;
	}

	return type + ( offset !== 0 ? ( offset > 0 ? "+" : "" ) + OSApp.Dates.dhms2str( OSApp.Dates.sec2dhms( offset * 60 ) ) : "" );
};

// Translate program ID to it's name
OSApp.Programs.pidToName = function( pid ) {
	var pname = OSApp.Language._( "Program" ) + " " + pid;

	if ( pid === 255 || pid === 99 ) {
		pname = OSApp.Language._( "Manual program" );
	} else if ( pid === 254 || pid === 98 ) {
		pname = OSApp.Language._( "Run-once program" );
	} else if ( OSApp.Firmware.checkOSVersion( 210 ) && pid <= OSApp.currentSession.controller.programs.pd.length ) {
		pname = OSApp.currentSession.controller.programs.pd[ pid - 1 ][ 5 ];
	}

	return pname;
};

// Check each program and change the background color to red if disabled. Also apply program-disabled class for program hiding feature
OSApp.Programs.updateProgramHeader = function() {
	$( "#programs_list" ).find( "[id^=program-]" ).each( function( a, b ) {
		var item = $( b ),
			heading = item.find( ".ui-collapsible-heading-toggle" ),
			en = OSApp.Firmware.checkOSVersion( 210 ) ? ( OSApp.currentSession.controller.programs.pd[ a ][ 0 ] ) & 0x01 : OSApp.currentSession.controller.programs.pd[ a ][ 0 ];

		if ( en ) {
			heading.removeClass( "red" );
			heading.removeClass( "program-disabled" );
		} else {
			heading.addClass( "red" );
			heading.addClass( "program-disabled" );
		}
	} );
};

// Make the list of all programs, respecting the "hide disabled" option/waffle setting to toggle visibility of disabled programs
OSApp.Programs.makeAllPrograms = function() {
	if ( OSApp.currentSession.controller.programs.pd.length === 0 ) {
		return "<p class='center'>" + OSApp.Language._( "You have no programs currently added. Tap the Add button on the top right corner to get started." ) + "</p>";
	}

	var count = OSApp.currentSession.controller.programs.pd.length;
	var list = "<p class='center'>" + OSApp.Language._( "Click any program below to expand/edit. Be sure to save changes." ) + "</p>" +
		"<p class='center'>" + OSApp.Language._( "Number of Programs" ) + ": " + count + "</p>" +
		"<div data-role='collapsible-set'>";

	var numDisabledPrograms = 0;

	// Running from a collapsed row needs the saved durations, which firmware before 2.1.0 doesn't provide
	var canRun = OSApp.Firmware.checkOSVersion( 210 );

	for ( var i = 0; i < OSApp.currentSession.controller.programs.pd.length; i++ ) {
		var program = OSApp.Programs.readProgram( OSApp.currentSession.controller.programs.pd[ i ] );
		var name = OSApp.Utils.htmlEscape( program.name || OSApp.Language._( "Program" ) + " " + ( i + 1 ) );
		var runLabel = OSApp.Utils.htmlEscape( OSApp.Language._( "Run" ) ) + " " + name;
		var copyLabel = OSApp.Utils.htmlEscape( OSApp.Language._( "copy" ) );
		copyLabel = copyLabel.charAt( 0 ).toUpperCase() + copyLabel.slice( 1 ) + " " + name;
		var upLabel = OSApp.Utils.htmlEscape( OSApp.Language._( "Move up" ) );

		if ( program.en === 0) {
			numDisabledPrograms++;
		}

		list += `
			<fieldset id='program-${i}' data-role='collapsible'>
				<h3>
					${canRun ? `<button type='button' data-role='none' class='ui-btn ui-btn-icon-notext ui-icon-play ui-btn-corner-all program-icon program-run' title='${runLabel}' aria-label='${runLabel}'>${runLabel}</button>` : ""}
					<a ${( i > 0 ? "" : "style='visibility:hidden' " )} class='hidden ui-btn ui-btn-icon-notext ui-icon-arrow-u ui-btn-corner-all program-icon move-up' title='${upLabel}' aria-label='${upLabel}'></a>
					<button type='button' data-role='none' class='ui-btn ui-btn-icon-notext ui-icon-copy ui-btn-corner-all program-icon program-copy' title='${copyLabel}' aria-label='${copyLabel}'>${copyLabel}</button>
					<span class='program-name'>${name}</span>
				</h3>
			</fieldset>`;
	}

	if ( numDisabledPrograms ) {
		var disabledMessage = numDisabledPrograms > 1 ?
			OSApp.Language._( "disabled programs hidden. Tap 'Show Disabled' in the footer menu to view" ) :
			OSApp.Language._( "disabled program hidden. Tap 'Show Disabled' in the footer menu to view" );
		list += "<p class='center disabled-programs-note'>" + numDisabledPrograms + " " + disabledMessage + "</p>";
	}

	return list + "</div>";
};

OSApp.Programs.makeProgram = function( n, isCopy ) {
	if ( OSApp.Firmware.checkOSVersion( 210 ) ) {
		return OSApp.Programs.makeProgram21( n, isCopy );
	} else {
		return OSApp.Programs.makeProgram183( n, isCopy );
	}
};

OSApp.Programs.makeProgram183 = function( n, isCopy ) {

	// FIXME: see if we can refactor week array out to Constants
	var week = [ OSApp.Language._( "Monday" ), OSApp.Language._( "Tuesday" ), OSApp.Language._( "Wednesday" ), OSApp.Language._( "Thursday" ), OSApp.Language._( "Friday" ), OSApp.Language._( "Saturday" ), OSApp.Language._( "Sunday" ) ],
		list = "",
		id = isCopy ? "new" : n,
		days, i, j, setStations, program, page;

	if ( n === "new" ) {
		program = { "en":0, "weather":0, "type":0, "is_even":0, "is_odd":0, "duration":0, "interval":0, "start":0, "end":0, "days":[ 1, 0 ] };
	} else {
		program = OSApp.Programs.readProgram( OSApp.currentSession.controller.programs.pd[ n ] );
	}

	if ( typeof program.days === "string" ) {
		days = program.days.split( "" );
		for ( i = days.length; i--; ) {
			days[ i ] = days[ i ] | 0;
		}
	} else {
		days = [ 0, 0, 0, 0, 0, 0, 0 ];
	}
	if ( typeof program.stations !== "undefined" ) {
		setStations = program.stations.split( "" );
		for ( i = setStations.length - 1; i >= 0; i-- ) {
			setStations[ i ] = setStations[ i ] | 0;
		}
	}
	list += "<label for='en-" + id + "'><input data-mini='true' type='checkbox' " + ( ( program.en || n === "new" ) ? "checked='checked'" : "" ) + " name='en-" + id + "' id='en-" + id + "'>" + OSApp.Language._( "Enabled" ) + "</label>";
	list += "<fieldset data-role='controlgroup' data-type='horizontal' class='center'>";
	list += "<input data-mini='true' type='radio' name='rad_days-" + id + "' id='days_week-" + id + "' " +
			"value='days_week-" + id + "' " + ( ( program.type === OSApp.Constants.options.PROGRAM_TYPE_INTERVAL ) ? "" : "checked='checked'" ) + ">" +
		"<label for='days_week-" + id + "'>" + OSApp.Language._( "Weekly" ) + "</label>";
	list += "<input data-mini='true' type='radio' name='rad_days-" + id + "' id='days_n-" + id + "' " +
			"value='days_n-" + id + "' " + ( ( program.type === OSApp.Constants.options.PROGRAM_TYPE_INTERVAL ) ? "checked='checked'" : "" ) + ">" +
		"<label for='days_n-" + id + "'>" + OSApp.Language._( "Interval" ) + "</label>";
	list += "</fieldset><div id='input_days_week-" + id + "' " + ( ( program.type === OSApp.Constants.options.PROGRAM_TYPE_INTERVAL ) ? "style='display:none'" : "" ) + ">";

	list += "<div class='center'><p class='tight'>" + OSApp.Language._( "Restrictions" ) + "</p>" +
		"<select data-inline='true' data-mini='true' id='days_rst-" + id + "'>";
	list += "<option value='none' " + ( ( !program.is_even && !program.is_odd ) ? "selected='selected'" : "" ) + ">" + OSApp.Language._( "None" ) + "</option>";
	list += "<option value='odd' " + ( ( !program.is_even && program.is_odd ) ? "selected='selected'" : "" ) + ">" + OSApp.Language._( "Odd Days Only" ) + "</option>";
	list += "<option value='even' " + ( ( !program.is_odd && program.is_even ) ? "selected='selected'" : "" ) + ">" + OSApp.Language._( "Even Days Only" ) + "</option>";
	list += "</select></div>";

	list += "<div class='center'><p class='tight'>" + OSApp.Language._( "Days of the Week" ) + "</p>" +
		"<select " + ( $.mobile.window.width() > 560 ? "data-inline='true' " : "" ) + "data-mini='true' " +
			"multiple='multiple' data-native-menu='false' id='d-" + id + "'><option>" + OSApp.Language._( "Choose day(s)" ) + "</option>";

	for ( j = 0; j < week.length; j++ ) {
		list += "<option " + ( ( (program.type !== OSApp.Constants.options.PROGRAM_TYPE_INTERVAL) && days[ j ] ) ? "selected='selected'" : "" ) + " value='" + j + "'>" + week[ j ] + "</option>";
	}
	list += "</select></div></div>";

	list += "<div " + ( ( program.type === OSApp.Constants.options.PROGRAM_TYPE_INTERVAL ) ? "" : "style='display:none'" ) + " id='input_days_n-" + id + "' class='ui-grid-a'>";
	list += "<div class='ui-block-a'><label class='center' for='every-" + id + "'>" + OSApp.Language._( "Interval (Days)" ) + "</label>" +
		"<input data-wrapper-class='pad_buttons' data-mini='true' type='number' name='every-" + id + "' pattern='[0-9]*' id='every-" + id + "' " +
			"value='" + program.days[ 0 ] + "'></div>";
	list += "<div class='ui-block-b'><label class='center' for='starting-" + id + "'>" + OSApp.Language._( "Starting In" ) + "</label>" +
		"<input data-wrapper-class='pad_buttons' data-mini='true' type='number' name='starting-" + id + "' pattern='[0-9]*' " +
			"id='starting-" + id + "' value='" + program.days[ 1 ] + "'></div>";
	list += "</div>";

	list += "<fieldset data-role='controlgroup'><legend>" + OSApp.Language._( "Stations:" ) + "</legend>";

	for ( j = 0; j < OSApp.currentSession.controller.stations.snames.length; j++ ) {
		list += "<label for='station_" + j + "-" + id + "'><input " +
			( OSApp.Stations.isDisabled( j ) ? "data-wrapper-class='station-hidden hidden' " : "" ) +
			"data-mini='true' type='checkbox' " + ( ( ( typeof setStations !== "undefined" ) && setStations[ j ] ) ? "checked='checked'" : "" ) +
			" name='station_" + j + "-" + id + "' id='station_" + j + "-" + id + "'>" + OSApp.Utils.htmlEscape( OSApp.Stations.getName( j ) ) + "</label>";
	}

	list += "</fieldset>";
	list += "<fieldset data-role='controlgroup' data-type='horizontal' class='center'>";
	list += "<button class='ui-btn ui-mini' name='s_checkall-" + id + "' id='s_checkall-" + id + "'>" + OSApp.Language._( "Check All" ) + "</button>";
	list += "<button class='ui-btn ui-mini' name='s_uncheckall-" + id + "' id='s_uncheckall-" + id + "'>" + OSApp.Language._( "Uncheck All" ) + "</button>";
	list += "</fieldset>";

	list += "<div class='ui-grid-a'>";
	list += "<div class='ui-block-a'><label class='center' for='start-" + id + "'>" + OSApp.Language._( "Start Time" ) + "</label>" +
		"<button class='timefield pad_buttons' data-mini='true' id='start-" + id + "' value='" + program.start + "'>" +
		OSApp.Dates.minutesToTime( program.start ) + "</button></div>";
	list += "<div class='ui-block-b'><label class='center' for='end-" + id + "'>" + OSApp.Language._( "End Time" ) + "</label>" +
		"<button class='timefield pad_buttons' data-mini='true' id='end-" + id + "' value='" + program.end + "'>" +
		OSApp.Dates.minutesToTime( program.end ) + "</button></div>";
	list += "</div>";

	list += "<div class='ui-grid-a'>";
	list += "<div class='ui-block-a'><label class='pad_buttons center' for='duration-" + id + "'>" + OSApp.Language._( "Station Duration" ) + "</label>" +
		"<button class='pad_buttons' data-mini='true' name='duration-" + id + "' id='duration-" + id + "' value='" + program.duration + "'>" +
		OSApp.Dates.dhms2str( OSApp.Dates.sec2dhms( program.duration ) ) + "</button></div>";
	list += "<div class='ui-block-b'><label class='pad_buttons center' for='interval-" + id + "'>" + OSApp.Language._( "Program Interval" ) + "</label>" +
		"<button class='pad_buttons' data-mini='true' name='interval-" + id + "' id='interval-" + id + "' value='" + program.interval * 60 + "'>" +
		OSApp.Dates.dhms2str( OSApp.Dates.sec2dhms( program.interval * 60 ) ) + "</button></div>";
	list += "</div>";

	if ( isCopy === true || n === "new" ) {
		list += "<input data-mini='true' data-icon='check' type='submit' data-theme='b' name='submit-" + id + "' id='submit-" + id + "' " +
			"value='" + OSApp.Language._( "Save New Program" ) + "'>";
	} else {
		list += "<button data-mini='true' data-icon='check' data-theme='b' name='submit-" + id + "' id='submit-" + id + "'>" +
			OSApp.Language._( "Save Changes to Program" ) + " " + ( n + 1 ) + "</button>";
		list += "<button data-mini='true' data-icon='arrow-r' name='run-" + id + "' id='run-" + id + "'>" +
			OSApp.Language._( "Run Program" ) + " " + ( n + 1 ) + "</button>";
		list += "<button data-mini='true' data-icon='delete' class='red bold' data-theme='b' name='delete-" + id + "' id='delete-" + id + "'>" +
			OSApp.Language._( "Delete Program" ) + " " + ( n + 1 ) + "</button>";
	}

	page = $( list );

	page.find( "input[name^='rad_days']" ).on( "change", function() {
		var type = $( this ).val().split( "-" )[ 0 ],
			old;

		type = type.split( "_" )[ 1 ];
		if ( type === "n" ) {
			old = "week";
		} else {
			old = "n";
		}
		$( "#input_days_" + type + "-" + id ).show();
		$( "#input_days_" + old + "-" + id ).hide();
	} );

	page.find( "[id^='duration-'],[id^='interval-']" ).on( "click", function() {
		var dur = $( this ),
			isInterval = dur.attr( "id" ).match( "interval" ) ? 1 : 0,
			name = page.find( "label[for='" + dur.attr( "id" ) + "']" ).text();

		OSApp.UIDom.showDurationBox( {
			seconds: dur.val(),
			title: name,
			callback: function( result ) {
				dur.val( result );
				dur.text( OSApp.Dates.dhms2str( OSApp.Dates.sec2dhms( result ) ) );
			},
			maximum: isInterval ? 86340 : 65535,
			granularity: isInterval
		} );
	} );

	page.find( ".timefield" ).on( "click", function() {
		var time = $( this ),
			name = page.find( "label[for='" + time.attr( "id" ) + "']" ).text();

		OSApp.UIDom.showTimeInput( {
			minutes: time.val(),
			title: name,
			callback: function( result ) {
				time.val( result );
				time.text( OSApp.Dates.minutesToTime( result ) );
			}
		} );
	} );

	page.find( "[id^='s_checkall-']" ).on( "click", function() {
		page.find( "[id^='station_'][id$='-" + id + "']" ).prop( "checked", true ).checkboxradio( "refresh" );
		return false;
	} );

	page.find( "[id^='s_uncheckall-']" ).on( "click", function() {
		page.find( "[id^='station_'][id$='-" + id + "']" ).prop( "checked", false ).checkboxradio( "refresh" );
		return false;
	} );

	OSApp.UIDom.fixInputClick( page );

	return page;
};

OSApp.Programs.copyProgramName = function( name ) {
	var copyName = OSApp.Language._( "Copy of %s" ).replace( "%s", name ),
		size = parseInt( OSApp.currentSession.controller.programs.pnsize, 10 );

	return size > 0 ? copyName.slice( 0, size ) : copyName;
};

OSApp.Programs.makeProgram21 = function( n, isCopy ) {

	// FIXME: see if we can refactor week array out to Constants
	var week = [ OSApp.Language._( "Monday" ), OSApp.Language._( "Tuesday" ), OSApp.Language._( "Wednesday" ), OSApp.Language._( "Thursday" ), OSApp.Language._( "Friday" ), OSApp.Language._( "Saturday" ), OSApp.Language._( "Sunday" ) ],
		list = "",
		id = isCopy ? "new" : n,
		days, escapedProgramName, i, j, program, page, times, time, unchecked;

	if ( n === "new" ) {
		program = { "name":"", "en":0, "weather":0, "type":0, "is_even":0, "is_odd":0, "interval":0, "start":0, "days":[ 1, 0 ], "repeat":0, "stations":[] };
	} else {
		program = OSApp.Programs.readProgram( OSApp.currentSession.controller.programs.pd[ n ] );
	}
	if ( isCopy === true && n !== "new" ) {

		// A copy keeps the settings but gets its own name, so it isn't mistaken for the original
		program.name = OSApp.Programs.copyProgramName( program.name || OSApp.Language._( "Program" ) + " " + ( n + 1 ) );
	}
	escapedProgramName = OSApp.Utils.htmlEscape( program.name || "" );

    const _pd = ( n !== "new" ) ? OSApp.currentSession.controller.programs.pd[ n ] : null;
    const _rawAdj = ( _pd && _pd[ 7 ] ) || {};
    const adjustment = {
        flag: _rawAdj.flag ?? 0,
        uuid: _rawAdj.uuid ?? 0,
        splits: Array.isArray( _rawAdj.splits ) ? _rawAdj.splits : [],
        maxSplits: _rawAdj.maxSplits
    };
    const senAdjEnabled = ( adjustment.flag & 1 ) === 1;

	if ( typeof program.days === "string" ) {
		days = program.days.split( "" );
		for ( i = days.length; i--; ) {
			days[ i ] = days[ i ] | 0;
		}
	} else {
		days = [ 0, 0, 0, 0, 0, 0, 0 ];
	}

	if ( typeof program.start === "object" ) {
		times = program.start;
	} else {
		times = [ program.start, -1, -1, -1 ];
	}

	// Group basic settings visually
	list += "<div style='margin-top:5px' class='ui-corner-all'>";
	list += "<div class='ui-bar ui-bar-a'><h3>" + OSApp.Language._( "Basic Settings" ) + "</h3></div>";
	list += "<div class='ui-body ui-body-a center'>";

	// Program name
	list += "<label for='name-" + id + "'>" + OSApp.Language._( "Program Name" ) + "</label>" +
		"<input data-mini='true' type='text' name='name-" + id + "' id='name-" + id + "' maxlength='" + OSApp.currentSession.controller.programs.pnsize + "' " +
		"placeholder='" + OSApp.Language._( "Program" ) + " " + ( OSApp.currentSession.controller.programs.pd.length + 1 ) + "' value=\"" + escapedProgramName + "\">";

	// Program enable/disable flag
	list += "<label for='en-" + id + "'><input data-mini='true' type='checkbox' " +
		( ( program.en || n === "new" ) ? "checked='checked'" : "" ) + " name='en-" + id + "' id='en-" + id + "'>" + OSApp.Language._( "Enabled" ) + "</label>";

	if ( OSApp.Supported.dateRange() ) {
		var from = OSApp.Dates.getDateRangeStart( n ),
			to = OSApp.Dates.getDateRangeEnd( n ),
			dateRangeEnabled = OSApp.Dates.isDateRangeEnabled( n );

		list += "<label for='use-dr-" + id + "'>" +
					"<input data-mini='true' type='checkbox' " +
						( dateRangeEnabled ? "checked='checked'" : "" ) + " name='use-dr-" + id + "' id='use-dr-" + id + "'>" +
					 OSApp.Language._( "Enable Date Range" ) +
				"</label>";

		list += "<div id='date-range-options-" + id + "'" + ( dateRangeEnabled ? "" : " style='display:none'" ) + ">";
		list += "<div class='ui-grid-a' style=''>" +
						"<div class='ui-block-a drfrom'>" +
							"<label class='center' for='from-dr-" + id + "'>" + OSApp.Language._( "From (mm/dd)" ) + "</label>" +
							"<div class='dr-input'>" +
								"<input type='text' placeholder='MM/DD' id='from-dr-" + id + "' value=" + OSApp.Dates.decodeDate( from ) + "></input>" +
							"</div>" +
						"</div>" +
						"<div class='ui-block-b drto'>" +
							"<label class='center' for='to-dr-" + id + "'>" + OSApp.Language._( "To (mm/dd)" ) + "</label>" +
							"<div class='dr-input'>" +
								"<input type='text' placeholder='MM/DD' id='to-dr-" + id + "' value=" + OSApp.Dates.decodeDate( to ) + "></input>" +
							"</div>" +
						"</div>" +
					"</div>" +
				"</div>";
	}

	// Show start time menu
	list += "<label class='center' for='start_1-" + id + "'>" + OSApp.Language._( "Start Time" ) + "</label><button class='timefield' data-mini='true' id='start_1-" + id +
		"' value='" + times[ 0 ] + "'>" + OSApp.Programs.readStartTime( times[ 0 ] ) + "</button>";

	list += "<hr class='program-section-divider'>";

	// Program weather control flag
	list += "<label for='uwt-" + id + "'><input data-mini='true' type='checkbox' " +
		( ( program.weather ) ? "checked='checked'" : "" ) + " name='uwt-" + id + "' id='uwt-" + id + "'>" + OSApp.Language._( "Use Weather Adjustment" ) + "</label>";

	// Sensor adjustments
	if ( OSApp.Supported.sensors() ) {
		list += "<label for='use-sn-" + id + "'>" +
					"<input data-mini='true' type='checkbox' " +
					( senAdjEnabled ? "checked='checked'" : "" ) + " data-sensor-adjustment-flag='" + adjustment.flag +
					"' name='use-sn-" + id + "' id='use-sn-" + id + "'>" +
					OSApp.Language._( "Use Sensor Adjustment" ) +
				"</label>";

		list += "<div id='sensor-options-" + id + "'" + ( senAdjEnabled ? "" : " style='display:none'" ) + ">";
        list += "<div class='ui-field-contain' style='align-items:flex-start'>" +
                    "<label for='sen-adj-sid-" + id + "'>" + OSApp.Language._( "Select Sensor" ) + "</label>" +
                    "<div style='flex:1;min-width:0'>" +
                        "<select data-mini='true' id='sen-adj-sid-" + id + "'></select>" +
                        "<div id='sen-adj-current-" + id + "' style='display:none;margin-top:4px;font-size:0.875em'>" +
                            OSApp.Language._( "Current Sensor Value" ) + ": " +
                            "<span class='sensor-current-value-text' id='sen-adj-current-text-" + id + "'></span>" +
                        "</div>" +
                    "</div>" +
                "</div>";
        list += "<div id='sensor-splits-wrap-" + id + "'>";
        list += "<table class='sensor-splits-table'>" +
                "<thead><tr>" +
                "<th scope='col'>" + OSApp.Language._( "Point" ) + "</th>" +
                "<th scope='col'>" + OSApp.Language._( "Sensor Value" ) + "</th>" +
                "<th scope='col'>" + OSApp.Language._( "Watering %" ) + "</th>" +
                "<th scope='col'></th>" +
                "</tr></thead>" +
                "<tbody id='sensor-splits-body-" + id + "'></tbody>" +
                "<tfoot><tr>" +
                "<td colspan='4' style='text-align:right;padding-right:0'><button type='button' id='sensor-add-split-" + id + "' data-mini='true' data-icon='plus' data-inline='true'>" + OSApp.Language._( "Add a Point" ) + "</button></td>" +
                "</tr></tfoot>" +
                "</table>";
        list += `<canvas id="sensor-chart-${id}" width="400" height="200"></canvas>`;
        list += "</div>";
		list += "</div>";
	}


	// Close basic settings group
	list += "</div></div></div></div>";

	// Group all program type options visually
	list += "<div style='margin-top:10px' class='ui-corner-all'>";
	list += "<div class='ui-bar ui-bar-a'><h3>" + OSApp.Language._( "Program Type" ) + "</h3></div>";
	list += "<div class='ui-body ui-body-a'>";

	// Controlgroup to handle program type (weekly/interval/singlerun/monthly)
	list += "<fieldset data-role='controlgroup' data-type='horizontal' class='center'>";
	list += "<input data-mini='true' type='radio' name='rad_days-" + id + "' id='days_week-" + id + "' " +
		"value='days_week-" + id + "' " + ( ( program.type === OSApp.Constants.options.PROGRAM_TYPE_WEEKLY ) ? "checked='checked'" : "" ) + ">" +
		"<label for='days_week-" + id + "'>" + OSApp.Language._( "Weekly" ) + "</label>";
	list += "<input data-mini='true' type='radio' name='rad_days-" + id + "' id='days_n-" + id + "' " +
		"value='days_n-" + id + "' " + ( ( program.type === OSApp.Constants.options.PROGRAM_TYPE_INTERVAL ) ? "checked='checked'" : "" ) + ">" +
		"<label for='days_n-" + id + "'>" + OSApp.Language._( "Interval" ) + "</label>";
	if( OSApp.Supported.singleRunAndMonthly() ){
		list += "<input data-mini='true' type='radio' name='rad_days-" + id + "' id='days_single-" + id + "' " +
			"value='days_single-" + id + "' " + ( ( program.type === OSApp.Constants.options.PROGRAM_TYPE_SINGLERUN ) ? "checked='checked'" : "" ) + ">" +
			"<label for='days_single-" + id + "'>" + OSApp.Language._( "Single Run" ) + "</label>";
		list += "<input data-mini='true' type='radio' name='rad_days-" + id + "' id='days_month-" + id + "' " +
			"value='days_month-" + id + "' " + ( ( program.type === OSApp.Constants.options.PROGRAM_TYPE_MONTHLY ) ? "checked='checked'" : "" ) + ">" +
			"<label for='days_month-" + id + "'>" + OSApp.Language._( "Monthly" ) + "</label>";
	}
	list += "</fieldset>";

	// Show weekly program options
	list += "<div id='input_days_week-" + id + "' " + ( ( program.type === OSApp.Constants.options.PROGRAM_TYPE_WEEKLY ) ? "" : "style='display:none'" ) + ">";
	list += "<div class='center'><p class='tight'>" + OSApp.Language._( "Days of the Week" ) + "</p>" +
		"<select " + ( $.mobile.window.width() > 560 ? "data-inline='true' " : "" ) + "data-mini='true' " +
			"multiple='multiple' data-native-menu='false' id='d-" + id + "'>" +
		"<option>" + OSApp.Language._( "Choose day(s)" ) + "</option>";
	for ( j = 0; j < week.length; j++ ) {
		list += "<option " + ( ( program.type === OSApp.Constants.options.PROGRAM_TYPE_WEEKLY && days[ j ] ) ? "selected='selected'" : "" ) + " value='" + j + "'>" + week[ j ] + "</option>";
	}
	list += "</select></div></div>";

	// Show interval program options
	list += "<div " + ( ( program.type === OSApp.Constants.options.PROGRAM_TYPE_INTERVAL ) ? "" : "style='display:none'" ) + " id='input_days_n-" + id + "' class='ui-grid-a'>";
	list += "<div class='ui-block-a'><label class='center' for='every-" + id + "'>" + OSApp.Language._( "Interval (Days)" ) + "</label>" +
		"<input data-wrapper-class='pad_buttons' data-mini='true' type='number' name='every-" + id + "' pattern='[0-9]*' " +
			"id='every-" + id + "' value='" + program.days[ 0 ] + "'></div>";
	list += "<div class='ui-block-b'><label class='center' for='starting-" + id + "'>" + OSApp.Language._( "Starting In" ) + "</label>" +
		"<input data-wrapper-class='pad_buttons' data-mini='true' type='number' name='starting-" + id + "' pattern='[0-9]*' " +
			"id='starting-" + id + "' value='" + program.days[ 1 ] + "'></div>";
	list += "</div>";

	// Show singlerun program options
	list += "<div " + ( ( program.type === OSApp.Constants.options.PROGRAM_TYPE_SINGLERUN ) ? "" : "style='display:none'" ) + " id='input_days_single-" + id + "'>";
	list += "<div class='center'><p class='tight'>" + OSApp.Language._( "Start Date (mm/dd/yyyy)" ) + "</p>" +
		"<input type='text' id='singleDate-" + id + "' value='" + OSApp.Dates.epochToDate(program.days[ 0 ]) + "'></div>";
	list += "</div>";

	// Show monthly program options
	list += "<div id='input_days_month-" + id + "' " + ( ( program.type === OSApp.Constants.options.PROGRAM_TYPE_MONTHLY ) ? "" : "style='display:none'" ) + ">";
	list += "<div class='center'><p class='tight'>" + OSApp.Language._( "Day of the Month (Use 0 for the last day)" ) + "</p>" +
		"<input type='text' id='monthDay-" + id + "' value='" + program.days[ 0 ] + "'></div>";
	list += "</div>";

	// Show restriction options
	list += "<div class='center'><p class='tight'>" + OSApp.Language._( "Restrictions" ) + "</p><select data-inline='true' data-mini='true' id='days_rst-" + id + "'>";
	list += "<option value='none' " + ( ( !program.is_even && !program.is_odd ) ? "selected='selected'" : "" ) + ">" + OSApp.Language._( "None" ) + "</option>";
	list += "<option value='odd' " + ( ( !program.is_even && program.is_odd ) ? "selected='selected'" : "" ) + ">" + OSApp.Language._( "Odd Days Only" ) + "</option>";
	list += "<option value='even' " + ( ( !program.is_odd && program.is_even ) ? "selected='selected'" : "" ) + ">" + OSApp.Language._( "Even Days Only" ) + "</option>";
	list += "</select></div>";

	// Close program type group
	list += "</div></div>";

	// Group all stations visually
	list += "<div style='margin-top:10px' class='ui-corner-all'>";
	list += "<div class='ui-bar ui-bar-a'><h3 id='station-head'>" + OSApp.Language._( "Stations" ) + "</h3></div>";
	list += "<div class='ui-body ui-body-a'>";
	list += "<div class='ui-field-contain duration-input'>" +
			"<label for='set-all'> </label>" +
			"<button style='background-color:#fcfcfc' data-mini='true' id='set-all'>Quick Set</button></div>";

	var hideDisabled = $( "#programs" ).hasClass( "show-hidden" ) ? "" : "' style='display:none";

	// Show station duration inputs
	for ( j = 0; j < OSApp.currentSession.controller.stations.snames.length; j++ ) {
		if ( OSApp.Stations.isMaster( j ) ) {
			list += "<div class='ui-field-contain duration-input" + ( OSApp.Stations.isDisabled( j ) ? " station-hidden" + hideDisabled : "" ) + "'>" +
				"<label for='station_" + j + "-" + id + "'>" + OSApp.Utils.htmlEscape( OSApp.Stations.getName( j ) ) + ":</label>" +
				"<button disabled='true' data-mini='true' name='station_" + j + "-" + id + "' id='station_" + j + "-" + id + "' value='0'>" +
				OSApp.Language._( "Master" ) + "</button></div>";
		} else {
			time = program.stations[ j ] || 0;
			list += "<div class='ui-field-contain duration-input" + ( OSApp.Stations.isDisabled( j ) ? " station-hidden" + hideDisabled : "" ) + "'>" +
				"<label for='station_" + j + "-" + id + "'>" + OSApp.Utils.htmlEscape( OSApp.Stations.getName( j ) ) + ":</label>" +
				"<button " + ( time > 0 ? "class='green' " : "" ) + "data-mini='true' name='station_" + j + "-" + id + "' " +
					"id='station_" + j + "-" + id + "' value='" + time + "'>" + OSApp.Dates.getDurationText( time ) + "</button></div>";
		}
	}

	// Close station group
	list += "</div></div>";

	// Group all start time options visually
	list += "<div style='margin-top:10px' class='ui-corner-all'>";
	list += "<div class='ui-bar ui-bar-a'><h3>" + OSApp.Language._( "Additional Start Times" ) + "</h3></div>";
	list += "<div class='ui-body ui-body-a'>";

	// Controlgroup to handle start time type (repeating or set times)
	list += "<fieldset data-role='controlgroup' data-type='horizontal' class='center'>";
	list += "<input data-mini='true' type='radio' name='stype-" + id + "' id='stype_repeat-" + id + "' value='stype_repeat-" + id + "' " +
			( ( typeof program.start === "object" ) ? "" : "checked='checked'" ) + ">" +
		"<label for='stype_repeat-" + id + "'>" + OSApp.Language._( "Repeating" ) + "</label>";
	list += "<input data-mini='true' type='radio' name='stype-" + id + "' id='stype_set-" + id + "' value='stype_set-" + id + "' " +
			( ( typeof program.start === "object" ) ? "checked='checked'" : "" ) + ">" +
		"<label for='stype_set-" + id + "'>" + OSApp.Language._( "Fixed" ) + "</label>";
	list += "</fieldset>";

	// Show repeating start time options
	list += "<div " + ( ( typeof program.start === "object" ) ? "style='display:none'" : "" ) + " id='input_stype_repeat-" + id + "'>";
	list += "<div class='ui-grid-a'>";
	list += "<div class='ui-block-a'><label class='pad_buttons center' for='interval-" + id + "'>" + OSApp.Language._( "Repeat Every" ) + "</label>" +
		"<button class='pad_buttons' data-mini='true' name='interval-" + id + "' id='interval-" + id + "' " +
			"value='" + program.interval * 60 + "'>" + OSApp.Dates.dhms2str( OSApp.Dates.sec2dhms( program.interval * 60 ) ) + "</button></div>";
	list += "<div class='ui-block-b'><label class='pad_buttons center' for='repeat-" + id + "'>" + OSApp.Language._( "Repeat Count" ) + "</label>" +
		"<button class='pad_buttons' data-mini='true' name='repeat-" + id + "' id='repeat-" + id + "' value='" + program.repeat + "'>" +
			program.repeat + "</button></div>";
	list += "</div></div>";

	// Show set times options
	list += "<table style='width:100%;" + ( ( typeof program.start === "object" ) ? "" : "display:none" ) + "' id='input_stype_set-" + id + "'><tr><th class='center'>" + OSApp.Language._( "Enable" ) + "</th><th>" + OSApp.Language._( "Start Time" ) + "</th></tr>";
	for ( j = 1; j < 4; j++ ) {
		unchecked = ( times[ j ] === -1 );
		list += "<tr><td data-role='controlgroup' data-type='horizontal' class='use_master center'><label for='ust_" + ( j + 1 ) + "'><input id='ust_" + ( j + 1 ) + "' type='checkbox' " + ( unchecked ? "" : "checked='checked'" ) + "></label></td>";
		list += "<td><button class='timefield' data-mini='true' type='time' id='start_" + ( j + 1 ) + "-" + id + "' value='" + ( unchecked ? 0 : times[ j ] ) + "'>" + OSApp.Programs.readStartTime( unchecked ? 0 : times[ j ] ) + "</button></td></tr>";
	}

	list += "</table>";

	// Close start time type group
	list += "</div></div>";

	// Show save, run and delete buttons
	if ( isCopy === true || n === "new" ) {
		list += "<button data-mini='true' data-icon='check' data-theme='b' id='submit-" + id + "'>" + OSApp.Language._( "Save New Program" ) + "</button>";
	} else {
		list += "<button data-mini='true' data-icon='check' data-theme='b' id='submit-" + id + "'>" + OSApp.Language._( "Save Changes to" ) + " <span class='program-name'>" + escapedProgramName + "</span></button>";
		list += "<button data-mini='true' data-icon='arrow-r' id='run-" + id + "'>" + OSApp.Language._( "Run" ) + " <span class='program-name'>" + escapedProgramName + "</span></button>";
		list += "<button data-mini='true' data-icon='delete' class='bold red' data-theme='b' id='delete-" + id + "'>" + OSApp.Language._( "Delete" ) + " <span class='program-name'>" + escapedProgramName + "</span></button>";
	}

	// Take HTML string and convert to jQuery object
	page = $( list );

	// Function to have live changing program time
	function updateProgramTime(){
		var runtimes = [];
		page.find( "[id^=station_]" ).each( function() {
			var dur = $( this );
			dur = parseInt( dur.val());
			runtimes.push(dur);
		} );
		var runtime = OSApp.Groups.calculateTotalRunningTime( runtimes );
		var hours = Math.floor(runtime / 3600);
		var minutes = Math.floor(runtime % 3600 / 60);
		var seconds = Math.floor(runtime % 3600 % 60);
		var displayRuntime = "" + (hours/10>>0) + (hours%10);
		displayRuntime += ":" + (minutes/10>>0) + (minutes%10);
		displayRuntime += ":" + (seconds/10>>0) + (seconds%10);
		page.find( "#station-head" ).text("Stations (Total Program Run Time: " + displayRuntime + ")");
	}

	updateProgramTime();

	var senAdjGraph = null;
	var currentLineValue = null;
	var currentLineColor = null;
	var refreshSensorAdjustment = null;
	function scheduleSensorAdjustmentResize() {
		if ( !senAdjGraph ) { return; }
		var $canvas = page.find( "#sensor-chart-" + id ),
			chart = senAdjGraph,
			pending = $canvas.data( "sensorAdjustmentResizeTimer" );
		if ( pending != null ) {
			clearTimeout( pending );
		}
		pending = setTimeout( function() {
			$canvas.removeData( "sensorAdjustmentResizeTimer" );
			if ( $canvas.data( "sensorAdjustmentChart" ) === chart ) {
				chart.resize();
			}
		}, 0 );
		$canvas.data( "sensorAdjustmentResizeTimer", pending );
	}

	if ( OSApp.Supported.sensors() ) {
    var $senSelect = page.find( "#sen-adj-sid-" + id );
    OSApp.Sensors.makeSensorSelect( $senSelect );
    $senSelect.val( adjustment.uuid );
    if ( $senSelect.val() === null ) { $senSelect.val( "0" ); }

    var SEN_ADJ_COLOR = {
        "sensor-value-valid": "#27ae60",
        "sensor-value-warning": "#e67e22",
        "sensor-value-clamped": "#5D99C3"
    };

    function updateSenAdjCurrentValue( uuid ) {
        var $splitsWrap = page.find( "#sensor-splits-wrap-" + id );
        var $wrap = page.find( "#sen-adj-current-" + id );
        var $text = page.find( "#sen-adj-current-text-" + id );

        if ( String( uuid ) === "0" ) {
            $splitsWrap.hide();
            $wrap.hide();
            currentLineValue = null;
            if ( senAdjGraph ) { senAdjGraph.update(); }
            return;
        }

        $splitsWrap.show();
		scheduleSensorAdjustmentResize();

        var sn = OSApp.currentSession.controller.sensors && OSApp.currentSession.controller.sensors.sn;
        var sensor = sn && sn.find( function( s ) { return String( s.uuid ) === String( uuid ); } );

        if ( !sensor || typeof sensor.value === "undefined" || sensor.value === null ) {
            $wrap.hide();
            currentLineValue = null;
            if ( senAdjGraph ) { senAdjGraph.update(); }
            return;
        }

        var unitShort = OSApp.Sensors.unitShort( sensor.unit );
        var status = sensor.status != null ? sensor.status : 1;
        var formatted = OSApp.Sensors.formatValue( sensor.value, unitShort, status );
        var text = formatted.text;
        var cls = formatted.cls;

        if ( !( status & OSApp.Sensors.STATUS.VALID ) ) {
            currentLineValue = null;
        } else {
            currentLineValue = sensor.value;
            currentLineColor = SEN_ADJ_COLOR[ cls ] || "#27ae60";
        }

        $text.text( text ).removeClass( "sensor-value-valid sensor-value-warning sensor-value-clamped" ).addClass( cls );
        $wrap.show();
        if ( senAdjGraph ) { senAdjGraph.update(); }
    }

    $senSelect.on( "change", function() {
        updateSenAdjCurrentValue( $( this ).val() );
    } );
    updateSenAdjCurrentValue( $senSelect.val() );
	refreshSensorAdjustment = function() {
		updateSenAdjCurrentValue( $senSelect.val() );
	};

	page.find( "#use-sn-" + id ).on( "change", function() {
		const showOptions = $( this ).is( ":checked" );
		page.find( "#sensor-options-" + id ).toggle( showOptions );
		if ( showOptions ) {
			scheduleSensorAdjustmentResize();
		}
	} );

	} // end if ( OSApp.Supported.sensors() )

	// When controlgroup buttons are toggled change relevant options
	page.find( "input[name^='rad_days'],input[name^='stype']" ).on( "change", function() {
		var input = $( this ).val().split( "-" )[ 0 ].split( "_" );

		$( "[id^='input_" + input[ 0 ] + "_']" ).hide();
		$( "#input_" + input[ 0 ] + "_" + input[ 1 ] + "-" + id ).show();
	} );

	// Display date range options when checkbox enabled
	if ( OSApp.Supported.dateRange() ) {
		page.find( "#use-dr-" + id ).on( "click", function() {
			page.find( "#date-range-options-" + id ).toggle();
		} );
	}

	if ( OSApp.Supported.sensors() ) {
        const splitPoints = adjustment.splits.map( v => ({ x: v.x, y: Math.round( v.y * 1000 ) / 10 }) );
        const maxSplits = adjustment.maxSplits != null ? adjustment.maxSplits : 8;
        const $tbody = page.find( `#sensor-splits-body-${id}` );

        const currentValueLinePlugin = {
            id: "currentValueLine",
            afterDraw: function( chart ) {
                if ( currentLineValue === null ) { return; }
                const xAxis = chart.scales.x;
                const yAxis = chart.scales.y;
                if ( !xAxis || !yAxis ) { return; }
                const xPixel = xAxis.getPixelForValue( currentLineValue );
                if ( xPixel < xAxis.left || xPixel > xAxis.right ) { return; }
                const ctx = chart.ctx;
                ctx.save();
                ctx.beginPath();
                ctx.moveTo( xPixel, yAxis.top );
                ctx.lineTo( xPixel, yAxis.bottom );
                ctx.lineWidth = 2;
                ctx.strokeStyle = currentLineColor || "#27ae60";
                ctx.setLineDash( [ 6, 3 ] );
                ctx.stroke();
                ctx.restore();
            }
        };

        const $senAdjCanvas = page.find( `#sensor-chart-${id}` );
        senAdjGraph = new Chart( $senAdjCanvas[ 0 ], {
            type: "line",
            options: {
                responsive: true,
                scales: {
                    x: {
                        type: "linear",
                        title: { display: true, text: OSApp.Language._( "Sensor Value" ) }
                    },
                    y: {
                        min: 0,
                        suggestedMax: 200,
                        title: { display: true, text: OSApp.Language._( "Watering %" ) },
                        ticks: { callback: function( v ) { return v + "%"; } }
                    }
                },
                plugins: {
                    legend: { display: false },
                    title: { display: false }
                }
            },
            plugins: [ currentValueLinePlugin ]
        } );
        $senAdjCanvas.data( "sensorAdjustmentChart", senAdjGraph );
		$( "html" ).on( "datarefresh", refreshSensorAdjustment );
		$senAdjCanvas.data( "sensorAdjustmentRefreshHandler", refreshSensorAdjustment );

        function updateGraph() {
            const valid = splitPoints
                .filter( p => Number.isFinite( p.x ) && Number.isFinite( p.y ) )
                .sort( ( a, b ) => a.x - b.x );
            const chartData = valid.slice();
            if ( chartData.length > 0 ) {
                chartData.unshift( { x: chartData[ 0 ].x - 10, y: chartData[ 0 ].y } );
                chartData.push( { x: chartData[ chartData.length - 1 ].x + 10, y: chartData[ chartData.length - 1 ].y } );
            }
            senAdjGraph.data = {
                datasets: [ { label: OSApp.Language._( "Watering %" ), data: chartData } ]
            };
            senAdjGraph.update();
        }

        function renderSplitRows() {
            $tbody.empty();

            splitPoints.forEach( function( point, idx ) {
                const $xInput = $( "<input type='number' class='split-x' step='any'>" ).attr( "placeholder", OSApp.Language._( "Sensor Value" ) );
                const $yInput = $( "<input type='number' class='split-y' min='0' step='0.1'>" ).attr( "placeholder", "%" );
                const deleteLabel = OSApp.Language._( "Delete" ) + " " + OSApp.Language._( "Point" ) + " " + ( idx + 1 );
                const $removeBtn = $( "<button type='button' class='ui-btn ui-btn-icon-notext ui-icon-delete ui-btn-corner-all split-remove'></button>" )
                    .attr( "aria-label", deleteLabel )
                    .attr( "title", deleteLabel );

                if ( Number.isFinite( point.x ) ) { $xInput.val( point.x ); }
                if ( Number.isFinite( point.y ) ) { $yInput.val( point.y ); }

                $xInput.on( "change", function() {
                    const val = parseFloat( $( this ).val() );
                    splitPoints[ idx ].x = Number.isFinite( val ) ? val : NaN;
                    updateGraph();
                } );

                $yInput.on( "change", function() {
                    const val = parseFloat( $( this ).val() );
                    splitPoints[ idx ].y = Number.isFinite( val ) ? val : NaN;
                    updateGraph();
                } );

                $removeBtn.on( "click", function( e ) {
                    e.preventDefault();
                    splitPoints.splice( idx, 1 );
                    renderSplitRows();
                } );

                $tbody.append(
                    $( "<tr></tr>" ).append(
                        $( "<th scope='row'></th>" ).text( idx + 1 ),
                        $( "<td></td>" ).append( $xInput ),
                        $( "<td></td>" ).append( $yInput ),
                        $( "<td></td>" ).append( $removeBtn )
                    )
                );
            } );

            $tbody.enhanceWithin();
            updateGraph();
        }

        const $addSplitBtn = page.find( `#sensor-add-split-${id}` );
        $addSplitBtn.on( "click", function() {
            if ( splitPoints.length >= maxSplits ) { return; }
            splitPoints.push( { x: NaN, y: NaN } );
            renderSplitRows();
            $tbody.find( "tr" ).last().find( ".split-x" ).focus();
        } );

        renderSplitRows();
	}

	// Handle interval duration input
	page.find( "[id^='interval-']" ).on( "click", function() {
		var dur = $( this ),
			name = page.find( "label[for='" + dur.attr( "id" ) + "']" ).text();

		OSApp.UIDom.showDurationBox( {
			seconds: dur.val(),
			title: name,
			callback: function( result ) {
				dur.val( result );
				dur.text( OSApp.Dates.dhms2str( OSApp.Dates.sec2dhms( result ) ) );
			},
			maximum: 86340,
			granularity: 1,
			preventCompression: true
		} );
	} );

	page.find( ".timefield" ).on( "click", function() {
		var time = $( this );

		OSApp.UIDom.showTimeInput( {
			minutes: time.val(),
			title: OSApp.Language._( "Start Time" ),
			showSun: OSApp.Firmware.checkOSVersion( 213 ) ? true : false,
			callback: function( result ) {
				time.val( result );
				time.text( OSApp.Programs.readStartTime( result ) );
			}
		} );
	} );

	// Handle repeat count button
	page.find( "[id^='repeat-']" ).on( "click", function() {
		var dur = $( this ),
			name = page.find( "label[for='" + dur.attr( "id" ) + "']" ).text();

			OSApp.UIDom.showSingleDurationInput( {
			data: dur.val(),
			title: name,
			label: OSApp.Language._( "Repeat Count" ),
			callback: function( result ) {
				dur.val( result ).text( result );
			},
			maximum: 1440
		} );
	} );

	// Handle set all button
	page.find( "#set-all" ).on( "click", function (){
		OSApp.UIDom.showDurationBox( {
			seconds: 60,
			title: "Set Duration",
			incrementalUpdate: false,
			callback: function( result ) {
				page.find( "[id^=station_]" ).each( function() {
					var dur = $( this );
					var stationId = parseInt( dur.attr( "id" ).split( "_" )[ 1 ].split( "-" )[ 0 ] );
					if ( OSApp.Stations.isMaster( stationId ) ) {
						return;
					}
					dur.val( result ).addClass( "green" );
					dur.text( OSApp.Dates.getDurationText( result ) );
					if ( result === 0 ) {
						dur.removeClass( "green" );
					}
				} );
				updateProgramTime();
			},
			maximum: 65535
		} );
	} );

	// Handle all station duration inputs
	page.find( "[id^=station_]" ).on( "click", function() {
		var dur = $( this ),
			name = OSApp.Stations.getName( dur.attr( "id" ).split( "_" )[ 1 ].split( "-" )[ 0 ] );

		OSApp.UIDom.showDurationBox( {
			seconds: dur.val(),
			title: name,
			callback: function( result ) {
				dur.val( result ).addClass( "green" );
				dur.text( OSApp.Dates.getDurationText( result ) );

				if ( result === 0 ) {
					dur.removeClass( "green" );
				}
				updateProgramTime();
			},
			maximum: 65535,
			showSun: OSApp.Firmware.checkOSVersion( 214 ) ? true : false
		} );
	} );

	OSApp.UIDom.fixInputClick( page );

	return page;
};

OSApp.Programs.destroySensorAdjustmentCharts = function( root ) {
	$( root ).find( "canvas[id^='sensor-chart-']" ).each( function() {
		const $canvas = $( this );
		const chart = $canvas.data( "sensorAdjustmentChart" );
		const refreshHandler = $canvas.data( "sensorAdjustmentRefreshHandler" );
		const resizeTimer = $canvas.data( "sensorAdjustmentResizeTimer" );

		if ( resizeTimer != null ) {
			clearTimeout( resizeTimer );
		}
		if ( chart && typeof chart.destroy === "function" ) {
			chart.destroy();
		}
		if ( refreshHandler ) {
			$( "html" ).off( "datarefresh", refreshHandler );
		}
		$canvas.removeData( "sensorAdjustmentChart sensorAdjustmentRefreshHandler sensorAdjustmentResizeTimer" );
	} );
};

OSApp.Programs.waitForProgramAdjustments = function( runButton, controller, request ) {
	if ( !request || typeof request.done !== "function" || typeof request.fail !== "function" ) {
		return;
	}

	// Buttons with their own tooltip (the Run icon on collapsed rows) get it back afterwards
	runButton.each( function() {
		$( this ).data( "baseTitle", $( this ).attr( "title" ) || "" );
	} );

	runButton
		.data( "programAdjustmentRequest", request )
		.prop( "disabled", true )
		.addClass( "ui-state-disabled" )
		.removeAttr( "title" )
		.attr( "aria-busy", "true" );

	function getCurrentButtons() {
		if ( OSApp.currentSession.controller !== controller ) {
			return $();
		}
		return runButton.filter( function() {
			return $.contains( document, this ) && $( this ).data( "programAdjustmentRequest" ) === request;
		} );
	}

	function releaseButtons( buttons, adjustmentsAvailable ) {
		buttons
			.prop( "disabled", false )
			.removeClass( "ui-state-disabled" )
			.removeAttr( "aria-busy" )
			.removeData( "programAdjustmentRequest" );
		if ( adjustmentsAvailable ) {
			buttons.each( function() {
				var title = $( this ).data( "baseTitle" );
				if ( title ) {
					$( this ).attr( "title", title );
				} else {
					$( this ).removeAttr( "title" );
				}
			} );
		} else {
			buttons.attr( "title", OSApp.Language._( "Program adjustments are unavailable." ) );
		}
	}

	request.done( function( data ) {
		var currentButtons = getCurrentButtons();
		if ( !currentButtons.length ) {
			return;
		}
		if ( !OSApp.Programs.isProgramAdjustmentDataValid( data, controller ) ) {
			releaseButtons( currentButtons, false );
			return;
		}
		releaseButtons( currentButtons, true );
	} ).fail( function() {
		releaseButtons( getCurrentButtons(), false );
	} );
};

OSApp.Programs.isProgramAdjustmentDataValid = function( data, controller ) {
	var programs = controller && controller.programs && controller.programs.pd;
	if ( !Array.isArray( programs ) || !data || !Array.isArray( data.jpa ) || data.jpa.length !== programs.length ) {
		return false;
	}
	if ( Object.prototype.hasOwnProperty.call( data, "maxrt" ) &&
		( !Number.isInteger( data.maxrt ) || data.maxrt <= 0 ) ) {
		return false;
	}
	return data.jpa.every( function( adjustment ) {
		return adjustment &&
			Number.isFinite( adjustment.wa ) && adjustment.wa >= 0 &&
			Number.isFinite( adjustment.sa ) && adjustment.sa >= 0 &&
			Number.isFinite( adjustment.ta ) && adjustment.ta >= 0;
	} );
};

OSApp.Programs.clearProgramAdjustmentData = function( controller ) {
	controller.jpaData = [];
	delete controller.jpaMaxRuntime;
};

OSApp.Programs.cacheProgramAdjustmentData = function( controller, data ) {
	controller.jpaData = data.jpa;
	if ( Object.prototype.hasOwnProperty.call( data, "maxrt" ) ) {
		controller.jpaMaxRuntime = data.maxrt;
	} else {
		delete controller.jpaMaxRuntime;
	}
};

OSApp.Programs.getSensorAdjustmentAvailability = function( program, controller ) {
	controller = controller || OSApp.currentSession.controller;
	var configured = !!( program && program[ 7 ] && ( ( Number( program[ 7 ].flag ) || 0 ) & 1 ) && Number( program[ 7 ].uuid ) ),
		result = { configured: configured, unavailable: false };

	if ( !configured || !Array.isArray( controller?.sensors?.sn ) ) {
		return result;
	}

	var sensor = controller.sensors.sn.find( function( item ) {
		return String( item.uuid ) === String( program[ 7 ].uuid );
	} );
	if ( !sensor ) {
		result.unavailable = true;
		return result;
	}
	if ( Number.isFinite( Number( sensor.flag ) ) && ( Number( sensor.flag ) & 1 ) === 0 ) {
		result.unavailable = true;
		return result;
	}
	if ( Number.isFinite( Number( sensor.status ) ) ) {
		var status = Number( sensor.status ),
			unhealthy = !( status & OSApp.Sensors.STATUS.VALID ) ||
				( status & ( OSApp.Sensors.STATUS.ERROR | OSApp.Sensors.STATUS.STALE ) );
		result.unavailable = !!unhealthy;
	}
	return result;
};

OSApp.Programs.getSenAdjURL = function (id) {
    const vals = [];

    function validationError( message ) {
        const error = new Error( message );
        error.name = "SensorAdjustmentValidationError";
        return error;
    }

	const _pd = ( id !== "new" ) ? OSApp.currentSession.controller.programs.pd[ id ] : null;
	const $enabled = $( "#use-sn-" + id );
	const _formFlag = Number( $enabled.attr( "data-sensor-adjustment-flag" ) );
	const _existingFlag = Number.isInteger( _formFlag ) ? _formFlag : ( ( _pd && _pd[ 7 ] && _pd[ 7 ].flag ) || 0 );
	const enabled = $enabled.is( ":checked" );
	const flag = enabled ? ( _existingFlag | 1 ) : ( _existingFlag & ~1 );
	const uuid = $( "#sen-adj-sid-" + id ).val() || "0";

	if ( uuid === "0" ) {
		if ( enabled ) {
			throw validationError( OSApp.Language._( "Error: Select a sensor before enabling sensor adjustment." ) );
		}
		return `&snadj=${flag},0`;
	}

    $( `#sensor-splits-body-${id}` ).find( "tr" ).each( function() {
        const x = parseFloat( $( this ).find( ".split-x" ).val() );
        const y = parseFloat( $( this ).find( ".split-y" ).val() );

        // When adjustment is disabled the editor is hidden, so invalid rows are
        // skipped rather than blocking the save with errors the user cannot see.
        if ( !Number.isFinite( x ) || !Number.isFinite( y ) ) {
            if ( enabled ) {
                throw validationError( OSApp.Language._( "Error: Complete or remove every sensor adjustment point." ) );
            }
            return;
        }
        if ( y < 0 ) {
            if ( enabled ) {
                throw validationError( OSApp.Language._( "Error: Watering percentages cannot be negative." ) );
            }
            return;
        }

        vals.push( [ x, y / 100, vals.length ] );
    } );

    if ( vals.length === 0 ) {
		if ( !enabled ) {
			return `&snadj=${flag},${uuid}`;
		}
        throw validationError( OSApp.Language._( "Error: Add at least one sensor adjustment point." ) );
    }

    vals.sort( ( a, b ) => a[ 0 ] - b[ 0 ] || a[ 2 ] - b[ 2 ] );

    const parts = [ flag, uuid ];
    vals.forEach( ( v ) => {
        parts.push( v[ 0 ], v[ 1 ] );
    } );

    return `&snadj=${parts.join( "," )}`;
};

OSApp.Programs.addProgram = function( copyID ) {
	copyID = ( copyID >= 0 ) ? copyID : "new";

	var page = $( "<div data-role='page' id='addprogram'>" +
				"<div class='ui-content' role='main' id='newprogram'>" +
					"<fieldset id='program-new'>" +
					"</fieldset>" +
				"</div>" +
			"</div>" ),
		submit = function() {
			OSApp.Programs.submitProgram( "new" );
			return false;
		},
		header = OSApp.UIDom.changeHeader( {
			title: OSApp.Language._( "Add Program" ),
			leftBtn: {
				icon: "carat-l",
				text: OSApp.Language._( "Back" ),
				class: "ui-toolbar-back-btn",
				on: OSApp.UIDom.checkChangesBeforeBack
			},
			rightBtn: {
				icon: "check",
				text: OSApp.Language._( "Submit" ),
				on: submit
			}
		} );

	page.find( "#program-new" ).html( OSApp.Programs.makeProgram( copyID, true ) ).one( "change input", function() {
		header.eq( 2 ).prop( "disabled", false ).addClass( "hasChanges" );
	} );

	page.find( "[id^='submit-']" ).on( "click", function() {
		OSApp.Programs.submitProgram( "new" );
		return false;
	} );

	page.one( "pagehide", function() {
		OSApp.Programs.destroySensorAdjustmentCharts( page );
		page.remove();
	} );

	if ( typeof copyID === "string" ) {
		header.eq( 2 ).prop( "disabled", true );
	}

	$( "#addprogram" ).remove();
	$.mobile.pageContainer.append( page );
};

OSApp.Programs.deleteProgram = function( id ) {
	var program = OSApp.Programs.pidToName( parseInt( id ) + 1 );

	OSApp.UIDom.areYouSure( OSApp.Language._( "Are you sure you want to delete program" ) + " " + OSApp.Utils.htmlEscape( program ) + "?", "", function() {
		$.mobile.loading( "show" );
		OSApp.Firmware.sendToOS( "/dp?pw=&pid=" + id ).then( function() {
			return OSApp.Sites.updateControllerPrograms( function() {
				$( "#programs" ).trigger( "programrefresh" );
				OSApp.Errors.showError( OSApp.Language._( "Program" ) + " " + program + " " + OSApp.Language._( "deleted" ) );
			} );
		} ).always( function() {
			$.mobile.loading( "hide" );
		} );
	} );
};

OSApp.Programs.submitProgram = function( id ) {
	$( "#program-" + id ).find( ".hasChanges" ).removeClass( "hasChanges" );

	if ( OSApp.Firmware.checkOSVersion( 210 ) ) {
		OSApp.Programs.submitProgram21( id );
	} else {
		OSApp.Programs.submitProgram183( id );
	}
};

OSApp.Programs.submitProgram183 = function( id ) {
	var program = [],
		days = [ 0, 0 ],
		stationSelected = 0,
		en = ( $( "#en-" + id ).is( ":checked" ) ) ? 1 : 0,
		daysin, i, s;

	program[ 0 ] = en;

	if ( $( "#days_week-" + id ).is( ":checked" ) ) {
		daysin = $( "#d-" + id ).val();
		daysin = ( daysin === null ) ? [] : OSApp.Utils.parseIntArray( daysin );
		for ( i = 0; i < 7; i++ ) {if ( $.inArray( i, daysin ) !== -1 ) {days[ 0 ] |= ( 1 << i ); }}
		if ( days[ 0 ] === 0 ) {
			OSApp.Errors.showError( OSApp.Language._( "Error: You have not selected any days of the week." ) );
			return;
		}
		if ( $( "#days_rst-" + id ).val() === "odd" ) {
			days[ 0 ] |= 0x80; days[ 1 ] = 1;
		} else if ( $( "#days_rst-" + id ).val() === "even" ) {
			days[ 0 ] |= 0x80; days[ 1 ] = 0;
		}
	} else if ( $( "#days_n-" + id ).is( ":checked" ) ) {
		days[ 1 ] = parseInt( $( "#every-" + id ).val(), 10 );
		if ( !( days[ 1 ] >= 2 && days[ 1 ] <= 128 ) ) {OSApp.Errors.showError( OSApp.Language._( "Error: Interval days must be between 2 and 128." ) );return;}
		days[ 0 ] = parseInt( $( "#starting-" + id ).val(), 10 );
		if ( !( days[ 0 ] >= 0 && days[ 0 ] < days[ 1 ] ) ) {OSApp.Errors.showError( OSApp.Language._( "Error: Starting in days wrong." ) );return;}
		days[ 0 ] |= 0x80;
	}
	program[ 1 ] = days[ 0 ];
	program[ 2 ] = days[ 1 ];

	program[ 3 ] = parseInt( $( "#start-" + id ).val() );
	program[ 4 ] = parseInt( $( "#end-" + id ).val() );

	if ( program[ 3 ] > program[ 4 ] ) {OSApp.Errors.showError( OSApp.Language._( "Error: Start time must be prior to end time." ) );return;}

	program[ 5 ] = parseInt( $( "#interval-" + id ).val() / 60 );

	var sel = $( "[id^=station_][id$=-" + id + "]" ),
		total = sel.length,
		nboards = total / 8;

	program[ 6 ] = parseInt( $( "#duration-" + id ).val() );
	var stations = [ 0 ], bid, sid;
	for ( bid = 0; bid < nboards; bid++ ) {
		stations[ bid ] = 0;
		for ( s = 0; s < 8; s++ ) {
			sid = bid * 8 + s;
			if ( $( "#station_" + sid + "-" + id ).is( ":checked" ) ) {
				stations[ bid ] |= 1 << s; stationSelected = 1;
			}
		}
	}
	program = JSON.stringify( program.concat( stations ) );

	if ( stationSelected === 0 ) {OSApp.Errors.showError( OSApp.Language._( "Error: You have not selected any stations." ) );return;}
	$.mobile.loading( "show" );
	if ( id === "new" ) {
		OSApp.Firmware.sendToOS( "/cp?pw=&pid=-1&v=" + program ).done( function() {
			OSApp.Sites.updateControllerPrograms( function() {
				$.mobile.document.one( "pageshow", function() {
					OSApp.Errors.showError( OSApp.Language._( "Program added successfully" ) );
				} );
				OSApp.UIDom.goBack();
			} );
		} ).always( function() {
			$.mobile.loading( "hide" );
		} );
	} else {
		OSApp.Firmware.sendToOS( "/cp?pw=&pid=" + id + "&v=" + program ).done( function() {
			OSApp.Sites.updateControllerPrograms( function() {
				$( "#programs" ).trigger( "programrefresh" );
				OSApp.Programs.updateProgramHeader();
			} );
			OSApp.Errors.showError( OSApp.Language._( "Program has been updated" ) );
		} ).always( function() {
			$.mobile.loading( "hide" );
		} );
	}
};

OSApp.Programs.submitProgram21 = function( id, ignoreWarning ) {
	var program = [],
		days = [ 0, 0 ],
		start = [ 0, 0, 0, 0 ],
		stationSelected = 0,
		en = ( $( "#en-" + id ).is( ":checked" ) ) ? 1 : 0,
		weather = ( $( "#uwt-" + id ).is( ":checked" ) ) ? 1 : 0,
		j = 0,
		minIntervalDays = OSApp.Firmware.checkOSVersion( 2199 ) ? 1 : 2,
		daysin, i, name, url, daterange;

	// Set enable/disable bit for program
	j |= ( en << 0 );

	// Set use weather flag
	j |= ( weather << 1 );

	// Set restriction flag
	if ( $( "#days_rst-" + id ).val() === "odd" ) {
		j |= ( 1 << 2 );
	} else if ( $( "#days_rst-" + id ).val() === "even" ) {
		j |= ( 2 << 2 );
	}

	// Set program type
	if ( $( "#days_n-" + id ).is( ":checked" ) ) {
		j |= ( 3 << 4 );
		days[ 1 ] = parseInt( $( "#every-" + id ).val(), 10 );

		if ( !( days[ 1 ] >= minIntervalDays && days[ 1 ] <= 128 ) ) {
			OSApp.Errors.showError( OSApp.Language._( "Error: Interval days must be between") + " " + minIntervalDays + " " + OSApp.Language._( "and 128." ) );
			return;
		}

		days[ 0 ] = parseInt( $( "#starting-" + id ).val(), 10 );

		if ( !( days[ 0 ] >= 0 && days[ 0 ] < days[ 1 ] ) ) {
			OSApp.Errors.showError( OSApp.Language._( "Error: Starting in days wrong." ) );
			return;
		}

	} else if ( $( "#days_month-" + id ).is( ":checked" ) ) {
		j |= ( 2 << 4 );
		days[ 0 ] = parseInt( $( "#monthDay-" + id ).val(), 10 );
		if ( days[ 0 ] < 0 || days[ 0 ] > 31) {
			OSApp.Errors.showerror( OSApp.Language._("Error: Day of month is out of bounds." ) );
			return;
		}

	} else if ( $( "#days_single-" + id ).is( ":checked" ) ) {
		j |= ( 1 << 4 );
		var time = OSApp.Dates.dateToEpoch( $( "#singleDate-" + id ).val());
		if ( time === -1 ){
			OSApp.Errors.showerror( OSApp.Language._( "Error: Start date is input incorrectly." ) );
			return;
		}
		days[ 0 ] = (time >> 8) & 0b11111111;
		days[ 1 ] = time & 0b11111111;

	} else if ( $( "#days_week-" + id ).is( ":checked" ) ) {
		j |= ( 0 << 4 );
		daysin = $( "#d-" + id ).val();
		daysin = ( daysin === null ) ? [] : OSApp.Utils.parseIntArray( daysin );
		for ( i = 0; i < 7; i++ ) {
			if ( $.inArray( i, daysin ) !== -1 ) {
				days[ 0 ] |= ( 1 << i );
			}
		}
		if ( days[ 0 ] === 0 ) {
			OSApp.Errors.showError( OSApp.Language._( "Error: You have not selected any days of the week." ) );
			return;
		}
	}

	// Set program start time type
	if ( $( "#stype_repeat-" + id ).is( ":checked" ) ) {
		j |= ( 0 << 6 );

		start[ 0 ] = parseInt( $( "#start_1-" + id ).val() );
		start[ 1 ] = parseInt( $( "#repeat-" + id ).val() );
		start[ 2 ] = parseInt( $( "#interval-" + id ).val() / 60 );
	} else if ( $( "#stype_set-" + id ).is( ":checked" ) ) {
		j |= ( 1 << 6 );
		var times = $( "[id^='start_'][id$='-" + id + "']" );

		times.each( function( a, b ) {
			var time = parseInt( b.value );

			if ( typeof time !== "number" || ( a > 0 && !$( "#ust_" + ( a + 1 ) ).is( ":checked" ) ) ) {
				time = -1;
			}

			start[ a ] = time;
		} );
	}

	var sel = $( "[id^=station_][id$=-" + id + "]" ),
		runTimes = [];

	sel.each( function() {
		var dur = parseInt( this.value );
		if ( parseInt( dur ) > 0 ) {
			stationSelected = 1;
		}
		runTimes.push( dur );
	} );

	program[ 0 ] = j;
	program[ 1 ] = days[ 0 ];
	program[ 2 ] = days[ 1 ];
	program[ 3 ] = start;
	program[ 4 ] = runTimes;

	name = $( "#name-" + id ).val();

	daterange = "";

	// Set date range parameters
	if ( OSApp.Supported.dateRange() ) {
		var enableDateRange = $( "#use-dr-" + id ).is( ":checked" ),
			from = $( "#from-dr-" + id ).val(),
			to = $( "#to-dr-" + id ).val();

		var isValidRange = OSApp.Dates.isValidDateRange( from, to );
		if ( !isValidRange ) {
			OSApp.Errors.showError( OSApp.Language._( "Error: date range is malformed" ) );
			return;
		} else {
			daterange = "&endr=" + ( enableDateRange ? 1 : 0 ) + "&from=" + OSApp.Dates.encodeDate( from ) + "&to=" + OSApp.Dates.encodeDate( to );
			program[ 0 ] |= ( enableDateRange ? ( 1 << 7 ) : 0 );
		}
	}

	url = "&v=" + JSON.stringify( program ) + "&name=" + encodeURIComponent( name );

    if ( OSApp.Supported.sensors() ) {
        try {
            url += OSApp.Programs.getSenAdjURL( id );
        } catch ( error ) {
            if ( error.name !== "SensorAdjustmentValidationError" ) {
                throw error;
            }
            OSApp.Errors.showError( error.message );
            return;
        }
    }

	if ( stationSelected === 0 ) {
		OSApp.Errors.showError( OSApp.Language._( "Error: You have not selected any stations." ) );
		return;
	}

	if ( !ignoreWarning && $( "#stype_repeat-" + id ).is( ":checked" ) && start[ 1 ] > 0 ) {
		var totalruntime = OSApp.Groups.calculateTotalRunningTime( runTimes );
		var repeatinterval = start[ 2 ] * 60;
		if ( totalruntime > repeatinterval ) {
			OSApp.UIDom.areYouSure( OSApp.Language._( "Warning: The repeat interval" ) + " (" + repeatinterval + " " + OSApp.Language._( "sec" ) + ") " + OSApp.Language._( "is less than the program run time" ) + " ( " + totalruntime + " " + OSApp.Language._( "sec" ) +").", OSApp.Language._( "Do you want to continue?" ), function() {
				OSApp.Programs.submitProgram21( id, true );
			} );
			return;
		}
	}

	// If the interval is an even number and a restriction is set, notify user of possible conflict
	if ( !ignoreWarning && ( ( j >> 4 ) & 0x03 ) === 3 && !( days[ 1 ] & 1 ) && ( ( j >> 2 ) & 0x03 ) > 0 ) {
		OSApp.UIDom.areYouSure( OSApp.Language._( "Warning: The use of odd/even restrictions with the selected interval day may result in the program not running at all." ), OSApp.Language._( "Do you want to continue?" ), function() {
			OSApp.Programs.submitProgram21( id, true );
		} );
		return;
	}

	$.mobile.loading( "show" );
	if ( id === "new" ) {
		OSApp.Firmware.sendToOS( "/cp?pw=&pid=-1" + url + daterange ).done( function() {
			OSApp.Sites.updateControllerPrograms( function() {
				$.mobile.document.one( "pageshow", function() {
					OSApp.Errors.showError( OSApp.Language._( "Program added successfully" ) );
				} );
				OSApp.UIDom.goBack();
			} );
		} ).always( function() {
			$.mobile.loading( "hide" );
		} );
	} else {
		OSApp.Firmware.sendToOS( "/cp?pw=&pid=" + id + url + daterange ).done( function() {
			OSApp.Sites.updateControllerPrograms( function() {
				$( "#programs" ).trigger( "programrefresh" );
				OSApp.Programs.updateProgramHeader();
				$( "#program-" + id ).find( ".program-name" ).text( name );
			} );
			OSApp.Errors.showError( OSApp.Language._( "Program has been updated" ) );
		} ).always( function() {
			$.mobile.loading( "hide" );
		} );
	}
};

OSApp.Programs.openRunProgramDialog = function (pid, stationsDurations, uwt, isRepeatProgram) {
	var $popup = $("#run-program-dialog");

	if (!$popup.length) {
		$popup = $(`
			<div data-role="popup" id="run-program-dialog" data-position-to="window" data-tolerance="15,15,15,15"
					 data-overlay-theme="b" data-theme="a" data-dismissible="false">
				<div class="ui-content">
					<h3 class="center" style="margin-top:0">${OSApp.Language._("Run this program?")}</h3>

					<fieldset data-role="controlgroup" data-mini="true">
						<label>
							<input type="checkbox" id="rp-apply-wl">
							${OSApp.Language._("Apply Weather Adjustment")} <span id="rp-apply-wl-percent"></span>
						</label>
					</fieldset>

				<fieldset data-role="controlgroup" data-mini="true" id="rp-sa-wrap" style="margin-top:6px;">
						<label>
							<input type="checkbox" id="rp-apply-sa">
							${OSApp.Language._("Apply Sensor Adjustment")} <span id="rp-apply-sa-percent"></span>
						</label>
					</fieldset>
					<p id="rp-sa-warning" class="sensor-hw-missing hidden"></p>

<fieldset data-role="controlgroup" data-mini="true" id="rp-repeat-wrap" style="display:none;margin-top:6px;">
						<label>
							<input type="checkbox" id="rp-create-single" checked>
							${OSApp.Language._("Create a single-run program for repeats")}
						</label>
					</fieldset>

					<div id="rp-qo-wrap" style="display:none;margin-top:10px;">
						<fieldset data-role="controlgroup" data-mini="true" id="rp-qo-group">
							<legend class="center"><b>${OSApp.Language._("Scheduling Option")}</b></legend>
							<label for="rp-qo-append"><input type="radio" name="rp-qo" id="rp-qo-append" value="0">${OSApp.Language._("Run After Others")}</label>
							<label for="rp-qo-insert"><input type="radio" name="rp-qo" id="rp-qo-insert" value="1">${OSApp.Language._("Run Now and Pause Others")}</label>
							<label for="rp-qo-replace"><input type="radio" name="rp-qo" id="rp-qo-replace" value="2" checked>${OSApp.Language._("Run Now and Cancel Others")}</label>
						</fieldset>
					</div>

					<div class="ui-grid-a" style="margin-top:12px;">
						<div class="ui-block-a"><a href="#" class="ui-btn ui-corner-all ui-shadow" id="rp-cancel">${OSApp.Language._("Cancel")}</a></div>
						<div class="ui-block-b"><a href="#" class="ui-btn ui-btn-b ui-corner-all ui-shadow" id="rp-run">${OSApp.Language._("Run")}</a></div>
					</div>
				</div>
			</div>
		`);

		$popup.appendTo($.mobile.pageContainer); // not inside a transformed div
		$popup.enhanceWithin();
		$popup.find( "input[name='rp-qo']" ).on( "change", function() {
			var selectedValue = $( this ).val();
			OSApp.Storage.set( { "runOnceQO": selectedValue } );
		} );
		$popup.popup(); // init
	}

	// Compute effective watering level and sensor adjustment factors
	var jpaData = OSApp.currentSession.controller.jpaData;
	var prog = pid != null ? OSApp.currentSession.controller.programs.pd[ pid ] : null;
	var effectiveWL, weatherPercent, weatherFromFirmware = false;

	if ( OSApp.Supported.sensors() && jpaData && pid != null && jpaData[ pid ] ) {
		weatherPercent = Math.round( jpaData[ pid ].wa * 100 );
		effectiveWL = weatherPercent;
		weatherFromFirmware = true;
	} else if ( prog ) {
		var wto = OSApp.currentSession.controller.settings.wto;
		var wls = OSApp.currentSession.controller.settings.wls;
		var weatherRestricted = OSApp.currentSession.controller.settings.wtrestr > 0 && ( prog[ 0 ] & 0x02 );
		var progtype = ( prog[ 0 ] >> 4 ) & 0x03;
		var intervalday = prog[ 2 ];
		if ( weatherRestricted ) {
			effectiveWL = 0;
		} else if ( wto && wto.mda === 100 &&
				 progtype === OSApp.Constants.options.PROGRAM_TYPE_INTERVAL &&
				 wls && wls.length > 0 ) {
			effectiveWL = wls[ Math.min( intervalday - 1, wls.length - 1 ) ];
		} else {
			effectiveWL = OSApp.currentSession.controller.options.wl ?? 100;
		}
		weatherPercent = effectiveWL;
	} else {
		effectiveWL = OSApp.currentSession.controller.options.wl ?? 100;
		weatherPercent = effectiveWL;
	}
	weatherPercent = Number.isFinite( Number( weatherPercent ) ) ?
		Math.min( 250, Math.max( 0, Math.round( Number( weatherPercent ) ) ) ) : 100;
	effectiveWL = weatherPercent;

	$popup.find( "#rp-apply-wl-percent" ).text( "(" + effectiveWL + "%)" );

	// Sensor adjustment — only available when jpaData exists and program has sensor adjustment enabled
	var progAdj = prog && prog[ 7 ];
	var saFactor = null;
	var sensorAdjustmentAvailability = OSApp.Programs.getSensorAdjustmentAvailability( prog );
	if ( OSApp.Supported.sensors() && jpaData && pid != null && jpaData[ pid ] &&
		 progAdj && ( ( progAdj.flag ?? 0 ) & 1 ) === 1 && ( progAdj.uuid ?? 0 ) !== 0 ) {
		saFactor = sensorAdjustmentAvailability.unavailable ? 1 : jpaData[ pid ].sa;
	}

	var $saCheckbox = $popup.find( "#rp-apply-sa" );
	if ( saFactor !== null ) {
		$popup.find( "#rp-apply-sa-percent" ).text( "(" + ( Math.round( saFactor * 1000 ) / 10 ) + "%)" );
		$saCheckbox.prop( { "checked": true, "disabled": false } );
		if ( $saCheckbox.closest( ".ui-checkbox" ).length ) {
			$saCheckbox.checkboxradio( "refresh" );
		}
		$popup.find( "#rp-sa-wrap" ).show();
		$popup.find( "#rp-sa-warning" )
			.text( OSApp.Language._( "Sensor adjustment is unavailable; using 100%." ) )
			.toggleClass( "hidden", !sensorAdjustmentAvailability.unavailable );
	} else {
		$popup.find( "#rp-sa-wrap" ).hide();
		$popup.find( "#rp-sa-warning" ).addClass( "hidden" );
	}

	// Store factors so the run handler doesn't need to recompute
	$popup.data( "weatherPercent", weatherPercent );
	$popup.data( "weatherFromFirmware", weatherFromFirmware );
	$popup.data( "saFactor", saFactor );
	$popup.data( "saUnavailable", saFactor !== null && !!sensorAdjustmentAvailability.unavailable );

	var apply = !!uwt;
	$("#rp-apply-wl").prop("checked", apply);
	if ($("#rp-apply-wl").closest(".ui-checkbox").length) {
		$("#rp-apply-wl").checkboxradio("refresh");
	}

	// Show/hide checkbox for repeating
	var $createSingle = $popup.find( "#rp-create-single" ).prop( "checked", true );
	if ( $createSingle.closest( ".ui-checkbox" ).length ) {
		$createSingle.checkboxradio( "refresh" );
	}
	$popup.find( "#rp-repeat-wrap" ).toggle( !!isRepeatProgram );

	// Show/hide scheduling options
	var supportsQO = OSApp.Firmware.checkOSVersion(2214);
	var hasActive = ( OSApp.StationQueue.isActive() !== -1 );
	$("#rp-qo-wrap").toggle(supportsQO && hasActive);

	// Rebind buttons
	$("#rp-cancel").off("click").on("click", function (e) {
		e.preventDefault();
		$popup.popup("close");
	});

	$popup.one("popupafteropen", function () {
		$(this).popup("reposition", { positionTo: "window" });
	});

	OSApp.Storage.get( "runOnceQO", function( data ) {
		// Check if we have a saved value (it defaults to "2" in the HTML)
		if ( data.runOnceQO && data.runOnceQO !== "2" ) {
			var radioButtons = $popup.find( "input[name='rp-qo']" );

			radioButtons.filter( "[value='2']" ).prop( "checked", false );
			radioButtons.filter( "[value='" + data.runOnceQO + "']" ).prop( "checked", true );

			// Refresh the widget if it's initialized
			if ( radioButtons.closest(".ui-checkbox").length || radioButtons.closest(".ui-radio").length ) {
				try {
					radioButtons.checkboxradio( "refresh" );
				} catch(e) {
					console.warn("Could not refresh rp-qo radio buttons: ", e);
				}
			}
		}
		// Finally, OPEN — safe because we called .popup() above
		// This is moved inside the async callback to ensure values are set first
		$popup.popup("open");
	} );
};

OSApp.Programs.expandProgram = function( program, getAdjustmentRequest ) {
	var id = parseInt( program.attr( "id" ).split( "-" )[ 1 ] );

	program.find( ".ui-collapsible-content" ).html( OSApp.Programs.makeProgram( id ) ).enhanceWithin().on( "change input click", function( e ) {
		if ( e.type === "click" && e.target.tagName !== "BUTTON" ) {
			return;
		}

		$( this ).off( "change input click" );
		program.find( "[id^='submit-']" ).addClass( "hasChanges" );
	} );

	program.find( "[id^='submit-']" ).on( "click", function() {
		OSApp.Programs.submitProgram( id );
		return false;
	} );

	program.find( "[id^='delete-']" ).on( "click", function() {
		OSApp.Programs.deleteProgram( id );
		return false;
	} );

	var runButton = program.find( "[id^='run-']" );
	var controller = OSApp.currentSession.controller;
	var adjustmentRequest = typeof getAdjustmentRequest === "function" ? getAdjustmentRequest() : null;
	OSApp.Programs.waitForProgramAdjustments( runButton, controller, adjustmentRequest );

	runButton.on( "click", function( e ) {
		if ( $( this ).prop( "disabled" ) ) {
			return false;
		}
		e.stopPropagation();
		OSApp.Programs.runProgram( id );
		return false;
	} );
};

// Open the Run dialog for a saved program and start it with the chosen options
OSApp.Programs.runProgram = function( id ) {
	var name = OSApp.Firmware.checkOSVersion( 210 ) ? OSApp.currentSession.controller.programs.pd[ id ][ 5 ] : "Program " + id;
	var annotation = name.slice(-2);
	if( ! ( annotation.length === 2 && annotation[0] === '>' ) ) annotation = "";

	// Build base durations array the same way your existing code does
	var runonce = [];
	if (OSApp.Firmware.checkOSVersion(210)) {
		runonce = OSApp.currentSession.controller.programs.pd[id][4].slice(0); // clone
	} else {
		// Legacy: one duration for all selected stations
		var durr = parseInt($("#duration-" + id).val());
		var stations = $("[id^='station_'][id$='-" + id + "']");
		$.each(stations, function () {
			runonce.push($(this).is(":checked") ? durr : 0);
		});
	}

	// detect repeat and interval in the program data
	var repeat = 0, interval = 0;
	if (OSApp.Supported.repeatedRunonce()) {
		const prog = OSApp.currentSession.controller.programs.pd[id];
		// startType bit: 0 => "repeating" style start times in current code path
		const startType = ((prog[0] >> 6) & 0x01);
		if (startType === 0) {
			repeat   = prog[3][1];  // repeat count
			interval = prog[3][2];  // repeat every
		}
	}

	var uwtChecked = ( OSApp.currentSession.controller.programs.pd[ id ][ 0 ] >> 1 ) & 1;
	var isRepeatProgram = ( interval > 0 ) && ( repeat > 0 );
	OSApp.Programs.openRunProgramDialog( id, runonce, uwtChecked, isRepeatProgram );
	$( "#rp-run" ).off( "click.runprog" ).one( "click.runprog", function (e) {
		e.preventDefault();
		$("#run-program-dialog").popup("close");

		var $rpPopup = $( "#run-program-dialog" );
		var applyWeather = $( "#rp-apply-wl" ).is( ":checked" );
		var weatherPercent = Number( $rpPopup.data( "weatherPercent" ) );
		applyWeather = applyWeather && Number.isFinite( weatherPercent ) && weatherPercent >= 0;
		var saFactor = $rpPopup.data( "saFactor" );
		var applySensor = $( "#rp-apply-sa" ).is( ":checked" ) &&
			Number.isFinite( saFactor ) && saFactor >= 0;
		var includeRepeats = isRepeatProgram && $( "#rp-create-single" ).is( ":checked" );

		var supportsQO = OSApp.Firmware.checkOSVersion(2214);
		var hasActive = ( OSApp.StationQueue.isActive() !== -1 );
		var qo = (supportsQO && hasActive) ? ($("input[name='rp-qo']:checked").val() || "2") : "2";

		if ( OSApp.Programs.canUseManualProgramStart( {
			includeRepeats: includeRepeats,
			applySensor: applySensor,
			applyWeather: applyWeather,
			weatherFromFirmware: !!$rpPopup.data( "weatherFromFirmware" )
		} ) ) {
			OSApp.Programs.submitManualProgramStart( id, applyWeather, applySensor && !$rpPopup.data( "saUnavailable" ), qo );
			return;
		}

		if ( applyWeather || applySensor ) {
			for ( var i = 0; i < runonce.length; i++ ) {
				var baseDuration = runonce[ i ] === 65534 || runonce[ i ] === 65535 ?
					OSApp.Stations.getStationDuration( runonce[ i ] ) : runonce[ i ];
				var adjustedDuration = Math.max( 0, Number( baseDuration ) || 0 );
				if ( applyWeather ) {
					adjustedDuration = Math.floor( adjustedDuration * weatherPercent / 100 );
				}
				if ( applySensor ) {
					adjustedDuration = Math.floor( adjustedDuration * saFactor );
				}
				runonce[ i ] = Number.isFinite( adjustedDuration ) ? Math.min( 65533, adjustedDuration ) : 65533;
			}
		}
		if ( !includeRepeats ) {
			interval = 0;
			repeat = 0;
		}

		runonce.push(0); // for legacy firmwares, need an extra element at the end

		OSApp.Stations.submitRunonce(runonce, interval, repeat, annotation, qo);
	} );
};

// Starting a program with /mp lets the controller announce it as a program start (MQTT, email, IFTTT).
// Use it only when the firmware will water exactly what the Run dialog shows; otherwise keep the
// run-once copy of the program, which applies the dialog's percentages itself:
// - /mp takes queue options from 2.2.1(4) and sensor adjustment from 2.2.1(5)
// - /mp runs each zone once, so runs that include the program's repeats need run-once
// - /mp's weather percentage matches the dialog only from 2.2.1(5), where both come from the same
//   firmware calculation (/jpa); 2.2.1(4) applies the global watering level instead
OSApp.Programs.canUseManualProgramStart = function( options ) {
	options = options || {};
	if ( !OSApp.Firmware.checkOSVersion( 2214 ) || options.includeRepeats ) {
		return false;
	}
	if ( options.applyWeather && !( options.weatherFromFirmware && OSApp.Firmware.checkOSVersion( 2215 ) ) ) {
		return false;
	}
	return !options.applySensor || OSApp.Firmware.checkOSVersion( 2215 );
};

OSApp.Programs.submitManualProgramStart = function( pid, useWeather, useSensor, qo ) {
	var session = OSApp.currentSession,
		controller = session.controller,
		name = controller.programs.pd[ pid ][ 5 ],
		isCurrentContext = function() {
			return OSApp.currentSession === session && OSApp.currentSession.controller === controller;
		};

	qo = Number( qo );
	qo = Number.isInteger( qo ) && qo >= 0 && qo <= 2 ? qo : 2;

	$.mobile.loading( "show" );
	// Never retry: if the controller accepted the start but the response was lost, a retry would queue it twice
	OSApp.Firmware.sendToOS( "/mp?pw=&pid=" + pid + "&uwt=" + ( useWeather ? 1 : 0 ) + "&qo=" + qo + ( useSensor ? "&usa=1" : "" ), undefined, {
		noRetry: true
	} ).done( function() {
		if ( !isCurrentContext() ) {
			return;
		}
		$.mobile.document.one( "pageshow", function() {
			if ( isCurrentContext() ) {
				OSApp.Errors.showError( name + ": " + OSApp.Language._( "Scheduled" ) );
			}
		} );
		OSApp.Status.refreshStatus();
		OSApp.UIDom.goBack();
	} ).fail( function( error ) {

		// Firmware rejections are already reported; without a response the run may still have started
		if ( isCurrentContext() && !( error && ( typeof error.result === "number" || error.status === 401 ) ) ) {
			OSApp.Errors.showError( OSApp.Language._( "The controller did not confirm the program start. Check the queue before running it again." ) );
			OSApp.Status.refreshStatus();
		}
	} ).always( function() {
		if ( isCurrentContext() ) {
			$.mobile.loading( "hide" );
		}
	} );
};
