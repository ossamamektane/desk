// Sync > TIME: the time zone Desk and every app use (time.js), Casablanca unless another is picked. It follows you
// to every device (shell-zone: { zone, at }, in Desk's file through keys.js), so hours never mix up between them.
// Picking one reloads Desk so every app uses it; one picked on another device is used here at the next start, or
// right away while Sync is open.
(function () {
  var KEY = "shell-zone", HOME = "Africa/Casablanca", $ = function (id) { return document.getElementById(id); };
  if (!$("zoneChange")) return;
  var city = function (z) { return z.split("/").pop().replace(/_/g, " "); };
  // Each zone's country (from the time zone database's zone.tab, and the older names browsers still use), by region:
  // "Africa:Casablanca MA,..." gives Africa/Casablanca, Morocco.
  var COUNTRY = {}, MAP = "Africa:Abidjan CI,Accra GH,Addis_Ababa ET,Algiers DZ,Asmara ER,Asmera ER,Bamako ML,Bangui CF,Banjul GM,Bissau GW,Blantyre MW,Brazzaville CG,Bujumbura BI,Cairo EG,Casablanca MA,Ceuta ES,Conakry GN,Dakar SN,Dar_es_Salaam TZ,Djibouti DJ,Douala CM,El_Aaiun EH,Freetown SL,Gaborone BW,Harare ZW,Johannesburg ZA,Juba SS,Kampala UG,Khartoum SD,Kigali RW,Kinshasa CD,Lagos NG,Libreville GA,Lome TG,Luanda AO,Lubumbashi CD,Lusaka ZM,Malabo GQ,Maputo MZ,Maseru LS,Mbabane SZ,Mogadishu SO,Monrovia LR,Nairobi KE,Ndjamena TD,Niamey NE,Nouakchott MR,Ouagadougou BF,Porto-Novo BJ,Sao_Tome ST,Tripoli LY,Tunis TN,Windhoek NA;America:Adak US,Anchorage US,Anguilla AI,Antigua AG,Araguaina BR,Argentina/Buenos_Aires AR,Argentina/Catamarca AR,Argentina/Cordoba AR,Argentina/Jujuy AR,Argentina/La_Rioja AR,Argentina/Mendoza AR,Argentina/Rio_Gallegos AR,Argentina/Salta AR,Argentina/San_Juan AR,Argentina/San_Luis AR,Argentina/Tucuman AR,Argentina/Ushuaia AR,Aruba AW,Asuncion PY,Atikokan CA,Bahia BR,Bahia_Banderas MX,Barbados BB,Belem BR,Belize BZ,Blanc-Sablon CA,Boa_Vista BR,Bogota CO,Boise US,Buenos_Aires AR,Cambridge_Bay CA,Campo_Grande BR,Cancun MX,Caracas VE,Catamarca AR,Cayenne GF,Cayman KY,Chicago US,Chihuahua MX,Ciudad_Juarez MX,Coral_Harbour CA,Cordoba AR,Costa_Rica CR,Coyhaique CL,Creston CA,Cuiaba BR,Curacao CW,Danmarkshavn GL,Dawson CA,Dawson_Creek CA,Denver US,Detroit US,Dominica DM,Edmonton CA,Eirunepe BR,El_Salvador SV,Fort_Nelson CA,Fortaleza BR,Glace_Bay CA,Godthab GL,Goose_Bay CA,Grand_Turk TC,Grenada GD,Guadeloupe GP,Guatemala GT,Guayaquil EC,Guyana GY,Halifax CA,Havana CU,Hermosillo MX,Indiana/Indianapolis US,Indiana/Knox US,Indiana/Marengo US,Indiana/Petersburg US,Indiana/Tell_City US,Indiana/Vevay US,Indiana/Vincennes US,Indiana/Winamac US,Indianapolis US,Inuvik CA,Iqaluit CA,Jamaica JM,Jujuy AR,Juneau US,Kentucky/Louisville US,Kentucky/Monticello US,Kralendijk BQ,La_Paz BO,Lima PE,Los_Angeles US,Louisville US,Lower_Princes SX,Maceio BR,Managua NI,Manaus BR,Marigot MF,Martinique MQ,Matamoros MX,Mazatlan MX,Mendoza AR,Menominee US,Merida MX,Metlakatla US,Mexico_City MX,Miquelon PM,Moncton CA,Monterrey MX,Montevideo UY,Montserrat MS,Nassau BS,New_York US,Nome US,Noronha BR,North_Dakota/Beulah US,North_Dakota/Center US,North_Dakota/New_Salem US,Nuuk GL,Ojinaga MX,Panama PA,Paramaribo SR,Phoenix US,Port-au-Prince HT,Port_of_Spain TT,Porto_Velho BR,Puerto_Rico PR,Punta_Arenas CL,Rankin_Inlet CA,Recife BR,Regina CA,Resolute CA,Rio_Branco BR,Santarem BR,Santiago CL,Santo_Domingo DO,Sao_Paulo BR,Scoresbysund GL,Sitka US,St_Barthelemy BL,St_Johns CA,St_Kitts KN,St_Lucia LC,St_Thomas VI,St_Vincent VC,Swift_Current CA,Tegucigalpa HN,Thule GL,Tijuana MX,Toronto CA,Tortola VG,Vancouver CA,Whitehorse CA,Winnipeg CA,Yakutat US;Antarctica:Casey AQ,Davis AQ,DumontDUrville AQ,Macquarie AU,Mawson AQ,McMurdo AQ,Palmer AQ,Rothera AQ,Syowa AQ,Troll AQ,Vostok AQ;Arctic:Longyearbyen SJ;Asia:Aden YE,Almaty KZ,Amman JO,Anadyr RU,Aqtau KZ,Aqtobe KZ,Ashgabat TM,Atyrau KZ,Baghdad IQ,Bahrain BH,Baku AZ,Bangkok TH,Barnaul RU,Beirut LB,Bishkek KG,Brunei BN,Calcutta IN,Chita RU,Colombo LK,Damascus SY,Dhaka BD,Dili TL,Dubai AE,Dushanbe TJ,Famagusta CY,Gaza PS,Hebron PS,Ho_Chi_Minh VN,Hong_Kong HK,Hovd MN,Irkutsk RU,Jakarta ID,Jayapura ID,Jerusalem IL,Kabul AF,Kamchatka RU,Karachi PK,Kathmandu NP,Katmandu NP,Khandyga RU,Kolkata IN,Krasnoyarsk RU,Kuala_Lumpur MY,Kuching MY,Kuwait KW,Macau MO,Magadan RU,Makassar ID,Manila PH,Muscat OM,Nicosia CY,Novokuznetsk RU,Novosibirsk RU,Omsk RU,Oral KZ,Phnom_Penh KH,Pontianak ID,Pyongyang KP,Qatar QA,Qostanay KZ,Qyzylorda KZ,Rangoon MM,Riyadh SA,Saigon VN,Sakhalin RU,Samarkand UZ,Seoul KR,Shanghai CN,Singapore SG,Srednekolymsk RU,Taipei TW,Tashkent UZ,Tbilisi GE,Tehran IR,Thimphu BT,Tokyo JP,Tomsk RU,Ulaanbaatar MN,Urumqi CN,Ust-Nera RU,Vientiane LA,Vladivostok RU,Yakutsk RU,Yangon MM,Yekaterinburg RU,Yerevan AM;Atlantic:Azores PT,Bermuda BM,Canary ES,Cape_Verde CV,Faeroe FO,Faroe FO,Madeira PT,Reykjavik IS,South_Georgia GS,St_Helena SH,Stanley FK;Australia:Adelaide AU,Brisbane AU,Broken_Hill AU,Darwin AU,Eucla AU,Hobart AU,Lindeman AU,Lord_Howe AU,Melbourne AU,Perth AU,Sydney AU;Europe:Amsterdam NL,Andorra AD,Astrakhan RU,Athens GR,Belgrade RS,Berlin DE,Bratislava SK,Brussels BE,Bucharest RO,Budapest HU,Busingen DE,Chisinau MD,Copenhagen DK,Dublin IE,Gibraltar GI,Guernsey GG,Helsinki FI,Isle_of_Man IM,Istanbul TR,Jersey JE,Kaliningrad RU,Kiev UA,Kirov RU,Kyiv UA,Lisbon PT,Ljubljana SI,London GB,Luxembourg LU,Madrid ES,Malta MT,Mariehamn AX,Minsk BY,Monaco MC,Moscow RU,Oslo NO,Paris FR,Podgorica ME,Prague CZ,Riga LV,Rome IT,Samara RU,San_Marino SM,Sarajevo BA,Saratov RU,Simferopol UA,Skopje MK,Sofia BG,Stockholm SE,Tallinn EE,Tirane AL,Ulyanovsk RU,Vaduz LI,Vatican VA,Vienna AT,Vilnius LT,Volgograd RU,Warsaw PL,Zagreb HR,Zurich CH;Indian:Antananarivo MG,Chagos IO,Christmas CX,Cocos CC,Comoro KM,Kerguelen TF,Mahe SC,Maldives MV,Mauritius MU,Mayotte YT,Reunion RE;Pacific:Apia WS,Auckland NZ,Bougainville PG,Chatham NZ,Chuuk FM,Easter CL,Efate VU,Enderbury KI,Fakaofo TK,Fiji FJ,Funafuti TV,Galapagos EC,Gambier PF,Guadalcanal SB,Guam GU,Honolulu US,Kanton KI,Kiritimati KI,Kosrae FM,Kwajalein MH,Majuro MH,Marquesas PF,Midway UM,Nauru NR,Niue NU,Norfolk NF,Noumea NC,Pago_Pago AS,Palau PW,Pitcairn PN,Pohnpei FM,Ponape FM,Port_Moresby PG,Rarotonga CK,Saipan MP,Tahiti PF,Tarawa KI,Tongatapu TO,Truk FM,Wake UM,Wallis WF";
  MAP.split(";").forEach(function (g) { var i = g.indexOf(":"), r = g.slice(0, i); g.slice(i + 1).split(",").forEach(function (e) { var s = e.lastIndexOf(" "); COUNTRY[r + "/" + e.slice(0, s)] = e.slice(s + 1); }); });
  var names; try { names = new Intl.DisplayNames(["en"], { type: "region" }); } catch (e) {}
  var country = function (z) { var c = COUNTRY[z]; try { return c ? names ? names.of(c) : c : ""; } catch (e) { return c; } };
  // "Casablanca, Morocco", like the iPhone's.
  var label = function (z) { var c = country(z); return city(z) + (c && c !== city(z) ? ", " + c : ""); };
  function picked() { try { var v = JSON.parse(localStorage.getItem(KEY) || "null"); return v && v.zone ? v.zone : HOME; } catch (e) { return HOME; } }
  var now = Date.deskZone || HOME, zones = []; try { zones = Intl.supportedValuesOf("timeZone"); } catch (e) {}
  if (zones.indexOf(HOME) < 0) zones.push(HOME); if (zones.indexOf(now) < 0) zones.push(now);
  zones.sort(function (a, b) { return label(a).localeCompare(label(b)); });
  var get = function (id) { return (window.DeskModal && DeskModal.isOpen() && DeskModal.get(id)) || $(id); };
  // The row: "Time Zone · Casablanca, Morocco", and the time there now ("17:10 · Sunday") so you see it's right.
  // Hours as Routine's 24-Hour Time says (synced, so every device writes them alike), else as the device does.
  var h24 = function () { try { var v = JSON.parse(localStorage.getItem("routine-data") || "null"); return v && v.settings && typeof v.settings.hour24 === "boolean" ? v.settings.hour24 : null; } catch (e) { return null; } };
  var hm = function (z) { var o = { timeZone: z, hour: "2-digit", minute: "2-digit" }, h = h24(); if (h !== null) o.hourCycle = h ? "h23" : "h12"; return new Date().toLocaleTimeString([], o); };
  // This device's own clock against the real time (the worker's Date): Desk shows the same zone everywhere, so two
  // devices only disagree when one's clock is off (often set by hand, its zone wrong). Desk then uses the real time
  // anyway (desk-clock, read by time.js in Desk and every app) and says so, under the time.
  var skew = 0, raw = Date.now.raw || Date.now;
  var ago = function (ms) { var m = Math.round(Math.abs(ms) / 6e4); return m >= 55 ? Math.round(m / 30) / 2 + " h" : m + " min"; };
  function note() {
    var d = new Date(), n = $("zoneNote"); $("zoneName").textContent = "· " + label(now); n.textContent = hm(now) + " · " + d.toLocaleDateString([], { weekday: "long" });
    if (Math.abs(skew) >= 12e4) { n.appendChild(document.createElement("br")); n.appendChild(document.createTextNode("This device's clock is " + ago(skew) + (skew > 0 ? " ahead" : " behind") + ". Desk uses the right time; for other apps, set the device's date and time to automatic.")); }
  }
  function check() {
    var w = window.Keys && Keys.worker && Keys.worker(); if (!w || !window.fetch || document.hidden) return;
    var t0 = raw();
    fetch(w + "/", { cache: "no-store" }).then(function (r) {
      var t1 = raw(), at = Date.parse(r.headers.get("Date") || ""); if (at !== at || t1 - t0 > 5000) return;
      skew = (t0 + t1) / 2 - (at + 500); // the header drops the milliseconds: on average half a second
      var kept = Math.abs(skew) >= 3e4 ? String(Math.round(skew)) : "0";
      try { if ((localStorage.getItem("desk-clock") || "0") !== kept) { localStorage.setItem("desk-clock", kept); if (window.dispatchEvent) window.dispatchEvent(new StorageEvent("storage", { key: "desk-clock" })); } } catch (e) {}
      note();
    }).catch(function () {});
  }
  note(); setInterval(note, 30000); check(); document.addEventListener("visibilitychange", check);
  // Change: a popup like the iPhone's. Search a city or country (words starting with what's typed: "mor", Morocco); each shows its time now; tap one to use it.
  var esc = function (t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;"); };
  function list() {
    var q = get("zoneSearch").value.trim().toLowerCase(), shown = zones.filter(function (z) { return !q || (" " + label(z) + " " + z).toLowerCase().replace(/[\/_,()-]/g, " ").indexOf(" " + q) >= 0; });
    get("zoneList").innerHTML = shown.length ? shown.map(function (z) { var t = esc(label(z)); return '<tr><td width="100%"><a role="link" tabindex="0" data-zone="' + z + '">' + (z === now ? "<b>" + t + "</b>" : t) + '</a></td><td align="right" nowrap><small>' + hm(z) + "</small></td></tr>"; }).join("") : "<tr><td><small>No time zones found.</small></td></tr>";
  }
  function close() { if (window.DeskModal) DeskModal.close(); $("zoneEditor").hidden = true; }
  $("zoneChange").addEventListener("click", function () {
    $("zoneSearch").value = ""; list(); $("zoneEditor").hidden = false; if (window.DeskModal) DeskModal.open($("zoneEditor"));
  });
  $("zoneCancel").addEventListener("click", close);
  $("zoneSearch").addEventListener("input", list);
  $("zoneList").addEventListener("click", function (e) {
    var a = e.target.closest("[data-zone]"); if (!a) return; e.preventDefault();
    var z = a.dataset.zone; close(); if (z === now) return;
    try { localStorage.setItem(KEY, JSON.stringify({ zone: z, at: Date.now() })); } catch (e2) {}
    if (window.Keys) Keys.shareNow();
    setTimeout(function () { location.reload(); }, 600); // a moment to send it to Desk's file
  });
  // Picked on another device: used now if Sync is open (nothing being edited), else at the next start.
  if (window.Keys) Keys.onChange(function () { if (picked() !== now && !$("syncView").hidden && $("zoneEditor").hidden && !document.hidden) location.reload(); });
})();
