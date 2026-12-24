/* eslint-disable */
// Build 26 of Scriptwright (commit 2677438), the last release before books, games and the page
// planner: its own repairs, merge, sync and backup code, bundled as it was and never edited. A phone
// and a PC update at different times, so src/sync/older.test.ts makes this code sync with today's.
// Made with Vite's library build from an entry that exports the names at the end of the file.
// src/model/ast.ts
var BLOCK_TYPES = [
	"scene",
	"action",
	"character",
	"paren",
	"dialogue",
	"transition",
	"shot",
	"note",
	"section",
	"synopsis",
	"pageBreak"
];
var device = "local";
var clock = () => (/* @__PURE__ */ new Date()).toISOString();
function deviceId() {
	return device;
}
function now() {
	return clock();
}
function uid() {
	const c = globalThis.crypto;
	if (c && typeof c.randomUUID === "function") return c.randomUUID();
	const b = /* @__PURE__ */ new Uint8Array(16);
	if (c && typeof c.getRandomValues === "function") c.getRandomValues(b);
	else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
	b[6] = b[6] & 15 | 64;
	b[8] = b[8] & 63 | 128;
	const h = Array.from(b, (x) => x.toString(16).padStart(2, "0"));
	return `${h.slice(0, 4).join("")}-${h.slice(4, 6).join("")}-${h.slice(6, 8).join("")}-${h.slice(8, 10).join("")}-${h.slice(10).join("")}`;
}
/** The studio order of revision colours. White is the first draft: no mark at all. */
var REVISION_SETS = [
	{
		id: "1",
		name: "Blue",
		color: "#8FB8E8"
	},
	{
		id: "2",
		name: "Pink",
		color: "#F2A7C3"
	},
	{
		id: "3",
		name: "Yellow",
		color: "#F0DC6E"
	},
	{
		id: "4",
		name: "Green",
		color: "#9BD3A0"
	},
	{
		id: "5",
		name: "Goldenrod",
		color: "#E0B64A"
	},
	{
		id: "6",
		name: "Buff",
		color: "#E6CFA0"
	},
	{
		id: "7",
		name: "Salmon",
		color: "#F4A58A"
	},
	{
		id: "8",
		name: "Cherry",
		color: "#E2607A"
	}
];
var newRevisions = () => ({
	sets: REVISION_SETS.map((s) => ({ ...s })),
	active: null
});
function makeBlock(type, text = "", extra = {}) {
	return {
		id: uid(),
		type,
		text,
		rev: 1,
		updatedAt: now(),
		deviceId: device,
		...extra
	};
}
function emptyTitlePage(title = "Untitled") {
	return {
		title,
		credit: "Written by",
		author: "",
		source: "",
		draft: "",
		contact: ""
	};
}
// src/model/rules.ts
/** Enter at the end of a block makes this kind of block next. */
var ENTER = {
	scene: "action",
	action: "action",
	character: "dialogue",
	paren: "dialogue",
	dialogue: "action",
	transition: "scene",
	shot: "action",
	note: "action",
	section: "scene",
	synopsis: "action",
	pageBreak: "action"
};
/** Enter on an empty block changes it instead of adding another empty one. */
var EMPTY_ENTER = {
	dialogue: "action",
	paren: "dialogue",
	character: "action",
	transition: "action",
	shot: "action"
};
var TRANSITIONS = [
	"CUT TO:",
	"FADE IN:",
	"FADE OUT.",
	"FADE TO BLACK.",
	"DISSOLVE TO:",
	"SMASH CUT TO:",
	"MATCH CUT TO:",
	"JUMP CUT TO:",
	"INTERCUT WITH:",
	"BACK TO:",
	"TIME CUT:"
];
// src/model/formats.ts
var NO = {
	name: "",
	short: "",
	hint: "",
	left: 1.5,
	width: 60,
	before: 1
};
var SCREENPLAY = {
	id: "screenplay",
	name: "Screenplay",
	about: "Film and single-camera TV: names in the middle, speeches in a narrow column.",
	el: {
		scene: {
			name: "Scene Heading",
			short: "Scene",
			hint: "INT. PLACE - DAY",
			left: 1.5,
			width: 60,
			before: 2,
			caps: true,
			bold: true
		},
		action: {
			name: "Action",
			short: "Action",
			hint: "What we see.",
			left: 1.5,
			width: 60,
			before: 1
		},
		character: {
			name: "Character",
			short: "Character",
			hint: "NAME",
			left: 3.7,
			width: 38,
			before: 1,
			caps: true
		},
		paren: {
			name: "Parenthetical",
			short: "Paren",
			hint: "(how)",
			left: 3.1,
			width: 25,
			before: 0
		},
		dialogue: {
			name: "Dialogue",
			short: "Dialogue",
			hint: "What they say.",
			left: 2.5,
			width: 35,
			before: 0
		},
		transition: {
			name: "Transition",
			short: "Transition",
			hint: "CUT TO:",
			left: 1.5,
			width: 20,
			before: 1,
			caps: true,
			align: "right"
		},
		shot: {
			name: "Shot",
			short: "Shot",
			hint: "CLOSE ON",
			left: 1.5,
			width: 60,
			before: 2,
			caps: true
		},
		section: {
			...NO,
			name: "Section",
			short: "Section",
			hint: "Act or sequence"
		}
	},
	printSection: false,
	enter: ENTER,
	emptyEnter: EMPTY_ENTER,
	beside: false,
	auto: {},
	dual: true,
	contd: true,
	intExt: true,
	sceneNumbers: true,
	transitions: TRANSITIONS,
	cueNames: [],
	shotStarts: [],
	unit: ["scene", "scenes"],
	starters: [
		{
			id: "blank",
			name: "A blank page",
			acts: []
		},
		{
			id: "film",
			name: "Feature film: three acts",
			acts: [
				"Act One",
				"Act Two",
				"Act Three"
			]
		},
		{
			id: "hour",
			name: "One-hour TV: teaser and four acts",
			acts: [
				"Teaser",
				"Act One",
				"Act Two",
				"Act Three",
				"Act Four"
			]
		},
		{
			id: "half",
			name: "Half-hour TV: cold open, three acts, tag",
			acts: [
				"Cold Open",
				"Act One",
				"Act Two",
				"Act Three",
				"Tag"
			]
		},
		{
			id: "short",
			name: "Short film: beginning, middle, end",
			acts: [
				"Beginning",
				"Middle",
				"End"
			]
		}
	],
	fileNote: ""
};
var ACT = {
	name: "Act",
	short: "Act",
	hint: "Act One",
	left: 1.5,
	width: 60,
	before: 2,
	caps: true,
	underline: true,
	bold: true,
	align: "center",
	newPage: true
};
var PROFILES = {
	screenplay: SCREENPLAY,
	stage: {
		id: "stage",
		name: "Stage play",
		about: "Acts and scenes centred, names centred, speeches the full width, stage directions set in and in brackets.",
		el: {
			scene: {
				name: "Scene",
				short: "Scene",
				hint: "Where and when (or leave empty)",
				left: 1.5,
				width: 60,
				before: 2,
				caps: true,
				underline: true,
				align: "center"
			},
			action: {
				name: "Stage Direction",
				short: "Direction",
				hint: "What happens on stage.",
				left: 3,
				width: 45,
				before: 1,
				parens: true,
				italic: true
			},
			character: {
				name: "Character",
				short: "Character",
				hint: "NAME",
				left: 1.5,
				width: 38,
				before: 1,
				caps: true,
				align: "center"
			},
			paren: {
				name: "Aside",
				short: "Aside",
				hint: "(how)",
				left: 3,
				width: 30,
				before: 0,
				italic: true
			},
			dialogue: {
				name: "Dialogue",
				short: "Dialogue",
				hint: "What they say.",
				left: 1.5,
				width: 60,
				before: 0
			},
			transition: {
				name: "Lights and Curtain",
				short: "Lights",
				hint: "BLACKOUT.",
				left: 1.5,
				width: 30,
				before: 1,
				caps: true,
				align: "right"
			},
			shot: {
				name: "Setting",
				short: "Setting",
				hint: "SETTING: A kitchen, early.",
				left: 3,
				width: 45,
				before: 1
			},
			section: ACT
		},
		printSection: true,
		enter: {
			...ENTER,
			dialogue: "character"
		},
		emptyEnter: { ...EMPTY_ENTER },
		beside: false,
		auto: { scene: {
			word: "SCENE",
			style: "digits",
			reset: "section"
		} },
		dual: false,
		contd: false,
		intExt: false,
		sceneNumbers: false,
		transitions: [
			"BLACKOUT.",
			"LIGHTS UP.",
			"LIGHTS FADE.",
			"CURTAIN.",
			"INTERVAL.",
			"END OF ACT.",
			"END OF PLAY."
		],
		cueNames: [],
		shotStarts: [
			"SETTING: ",
			"AT RISE: ",
			"TIME: "
		],
		unit: ["scene", "scenes"],
		starters: [
			{
				id: "blank",
				name: "A blank page",
				acts: []
			},
			{
				id: "one",
				name: "A one-act play",
				acts: ["Act One"]
			},
			{
				id: "two",
				name: "Two acts with an interval",
				acts: ["Act One", "Act Two"]
			},
			{
				id: "three",
				name: "Three acts",
				acts: [
					"Act One",
					"Act Two",
					"Act Three"
				]
			}
		],
		fileNote: "the acts as sections, each scene as a scene heading with its number written out, stage directions as action and settings as shots"
	},
	sitcom: {
		id: "sitcom",
		name: "Multi-camera sitcom",
		about: "Taped before an audience: speeches double-spaced, action in capitals, every scene on a new page.",
		el: {
			scene: {
				name: "Scene Heading",
				short: "Scene",
				hint: "INT. PLACE - DAY",
				left: 1.5,
				width: 60,
				before: 2,
				caps: true,
				underline: true,
				newPage: true
			},
			action: {
				name: "Action",
				short: "Action",
				hint: "WHAT WE SEE.",
				left: 1.5,
				width: 60,
				before: 1,
				caps: true
			},
			character: {
				name: "Character",
				short: "Character",
				hint: "NAME",
				left: 3.7,
				width: 38,
				before: 1,
				caps: true
			},
			paren: {
				name: "Parenthetical",
				short: "Paren",
				hint: "(HOW)",
				left: 3.1,
				width: 25,
				before: 0,
				caps: true
			},
			dialogue: {
				name: "Dialogue",
				short: "Dialogue",
				hint: "What they say.",
				left: 2.5,
				width: 35,
				before: 0,
				double: true
			},
			transition: {
				name: "Transition",
				short: "Transition",
				hint: "CUT TO:",
				left: 1.5,
				width: 20,
				before: 1,
				caps: true,
				align: "right"
			},
			shot: {
				name: "Shot",
				short: "Shot",
				hint: "ANGLE ON",
				left: 1.5,
				width: 60,
				before: 2,
				caps: true
			},
			section: ACT
		},
		printSection: true,
		enter: ENTER,
		emptyEnter: EMPTY_ENTER,
		beside: false,
		auto: {},
		dual: false,
		contd: true,
		intExt: true,
		sceneNumbers: true,
		transitions: TRANSITIONS,
		cueNames: [],
		shotStarts: [],
		unit: ["scene", "scenes"],
		starters: [
			{
				id: "blank",
				name: "A blank page",
				acts: []
			},
			{
				id: "two",
				name: "Cold open, two acts, tag",
				acts: [
					"Cold Open",
					"Act One",
					"Act Two",
					"Tag"
				]
			},
			{
				id: "three",
				name: "Cold open, three acts, tag",
				acts: [
					"Cold Open",
					"Act One",
					"Act Two",
					"Act Three",
					"Tag"
				]
			}
		],
		fileNote: "an ordinary screenplay with the acts as sections: the double spacing and the capitals are not in the file"
	},
	radio: {
		id: "radio",
		name: "Radio show",
		about: "Audio drama: the name at the left with the speech beside it, every cue numbered, sound and music on underlined lines.",
		el: {
			scene: {
				name: "Scene",
				short: "Scene",
				hint: "Where and when (or leave empty)",
				left: 1.5,
				width: 60,
				before: 2,
				caps: true,
				underline: true,
				bold: true
			},
			action: {
				name: "Direction",
				short: "Direction",
				hint: "A note for the actors or the studio.",
				left: 3.5,
				width: 40,
				before: 1,
				parens: true
			},
			character: {
				name: "Character",
				short: "Character",
				hint: "NAME",
				left: 2,
				width: 40,
				before: 1,
				caps: true
			},
			paren: {
				name: "Parenthetical",
				short: "Paren",
				hint: "(how)",
				left: 3.5,
				width: 30,
				before: 0
			},
			dialogue: {
				name: "Speech",
				short: "Speech",
				hint: "What they say.",
				left: 3.5,
				width: 40,
				before: 0
			},
			transition: {
				name: "Transition",
				short: "Transition",
				hint: "FADE OUT.",
				left: 1.5,
				width: 30,
				before: 1,
				caps: true,
				align: "right"
			},
			shot: {
				name: "Sound",
				short: "Sound",
				hint: "SOUND: A DOOR SHUTS.",
				left: 2,
				width: 55,
				before: 1,
				caps: true,
				underline: true
			},
			section: {
				...NO,
				name: "Part",
				short: "Part",
				hint: "Part One"
			}
		},
		printSection: false,
		enter: {
			...ENTER,
			dialogue: "character",
			shot: "character"
		},
		emptyEnter: {
			...EMPTY_ENTER,
			character: "shot",
			shot: "action"
		},
		beside: true,
		number: "sheet",
		numberShots: true,
		auto: { scene: {
			word: "SCENE",
			style: "digits"
		} },
		dual: false,
		contd: false,
		intExt: false,
		sceneNumbers: false,
		transitions: [
			"FADE IN.",
			"FADE OUT.",
			"CROSSFADE TO:",
			"CUT TO:",
			"MUSIC OUT.",
			"END OF EPISODE."
		],
		cueNames: ["NARRATOR", "ANNOUNCER"],
		shotStarts: [
			"SOUND: ",
			"MUSIC: ",
			"ATMOS: "
		],
		unit: ["scene", "scenes"],
		starters: [
			{
				id: "blank",
				name: "A blank page",
				acts: []
			},
			{
				id: "parts",
				name: "An episode in three parts",
				acts: [
					"Part One",
					"Part Two",
					"Part Three"
				]
			},
			{
				id: "serial",
				name: "A serial episode: recap, story, cliffhanger",
				acts: [
					"Recap",
					"Story",
					"Cliffhanger"
				]
			}
		],
		fileNote: "each scene as a scene heading with its number written out, sound and music lines as shots, directions as action. The cue numbers are only in the PDF"
	},
	comic: {
		id: "comic",
		name: "Graphic novel",
		about: "A comic script: PAGE and PANEL headings counted for you, a description, then numbered balloons, captions and sound effects.",
		el: {
			scene: {
				name: "Page",
				short: "Page",
				hint: "",
				left: 1.5,
				width: 60,
				before: 2,
				caps: true,
				underline: true,
				bold: true,
				newPage: true
			},
			action: {
				name: "Description",
				short: "Describe",
				hint: "What the artist draws.",
				left: 1.5,
				width: 60,
				before: 1
			},
			character: {
				name: "Speaker",
				short: "Speaker",
				hint: "NAME, CAPTION or SFX",
				left: 2,
				width: 40,
				before: 1,
				caps: true
			},
			paren: {
				name: "Balloon Kind",
				short: "Kind",
				hint: "(thought)",
				left: 3.5,
				width: 30,
				before: 0
			},
			dialogue: {
				name: "Balloon",
				short: "Balloon",
				hint: "The lettering.",
				left: 3.5,
				width: 40,
				before: 0
			},
			transition: {
				name: "Transition",
				short: "Transition",
				hint: "END OF CHAPTER.",
				left: 1.5,
				width: 30,
				before: 1,
				caps: true,
				align: "right"
			},
			shot: {
				name: "Panel",
				short: "Panel",
				hint: "",
				left: 1.5,
				width: 60,
				before: 1,
				caps: true,
				bold: true
			},
			section: {
				...NO,
				name: "Chapter",
				short: "Chapter",
				hint: "Chapter One"
			}
		},
		printSection: false,
		enter: {
			...ENTER,
			scene: "shot",
			shot: "action",
			dialogue: "character"
		},
		emptyEnter: {
			dialogue: "action",
			paren: "dialogue",
			character: "action",
			transition: "action",
			action: "shot"
		},
		beside: true,
		number: "scene",
		auto: {
			scene: {
				word: "PAGE",
				style: "words"
			},
			shot: {
				word: "PANEL",
				style: "digits",
				reset: "scene"
			}
		},
		dual: false,
		contd: false,
		intExt: false,
		sceneNumbers: false,
		transitions: [
			"END OF CHAPTER.",
			"TO BE CONTINUED.",
			"THE END."
		],
		cueNames: ["CAPTION", "SFX"],
		shotStarts: [],
		unit: ["page", "pages"],
		starters: [
			{
				id: "blank",
				name: "A blank page",
				acts: []
			},
			{
				id: "issue",
				name: "A single issue: opening, middle, ending",
				acts: [
					"Opening",
					"Middle",
					"Ending"
				]
			},
			{
				id: "book",
				name: "A graphic novel: three chapters",
				acts: [
					"Chapter One",
					"Chapter Two",
					"Chapter Three"
				]
			}
		],
		fileNote: "each PAGE as a scene heading and each PANEL as a shot, with their numbers written out, descriptions as action, and balloons as character and dialogue. The balloon numbers are only in the PDF"
	}
};
/** The profile for a stored format id. Anything unknown, and a script from before formats, is a screenplay. */
function profileOf(id) {
	return typeof id === "string" && Object.prototype.hasOwnProperty.call(PROFILES, id) ? PROFILES[id] : SCREENPLAY;
}
/** A stored format id put right: undefined for a screenplay, so old saves and new ones read the same. */
function tidyFormat(id) {
	const p = profileOf(id);
	return p.id === "screenplay" ? void 0 : p.id;
}
// src/model/tidy.ts
var isObj$3 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var str$1 = (v, d = "") => typeof v === "string" ? v : d;
var SAFE_ID = /^[\w.:-]{1,64}$/;
function safeId(id) {
	if (!id || SAFE_ID.test(id)) return id;
	let a = 0x811c9dc5, b = 0x9e3779b9 ^ id.length;
	for (let i = 0; i < id.length; i++) {
		const c = id.charCodeAt(i);
		a = Math.imul(a ^ c, 16777619);
		b = Math.imul(b ^ c + i, 0x85ebca6b) ^ b >>> 13;
	}
	const hex = (n) => (n >>> 0).toString(16).padStart(8, "0");
	return `id-${hex(a)}${hex(b)}`;
}
function tidyBlock(raw, seen) {
	if (!isObj$3(raw)) return null;
	let id = safeId(str$1(raw.id));
	if (!id || seen.has(id)) id = uid();
	seen.add(id);
	const type = BLOCK_TYPES.includes(str$1(raw.type)) ? raw.type : "action";
	const b = {
		id,
		type,
		text: str$1(raw.text),
		rev: typeof raw.rev === "number" && raw.rev > 0 ? Math.floor(raw.rev) : 1,
		updatedAt: str$1(raw.updatedAt) || now(),
		deviceId: str$1(raw.deviceId) || deviceId()
	};
	if ((type === "character" || type === "paren" || type === "dialogue") && str$1(raw.dualGroup) && (raw.dualSide === "L" || raw.dualSide === "R")) {
		b.dualGroup = safeId(str$1(raw.dualGroup));
		b.dualSide = raw.dualSide;
	}
	if (type === "scene" && str$1(raw.sceneNumber)) b.sceneNumber = str$1(raw.sceneNumber);
	if (raw.omitted === true) b.omitted = true;
	if (str$1(raw.revisionSetId)) b.revisionSetId = str$1(raw.revisionSetId);
	if (str$1(raw.color)) b.color = str$1(raw.color);
	if (Array.isArray(raw.takes)) {
		const takes = raw.takes.filter(isObj$3).map((t) => ({
			id: str$1(t.id) || uid(),
			text: str$1(t.text),
			at: str$1(t.at) || now()
		}));
		if (takes.length) b.takes = takes;
	}
	if (isObj$3(raw.fdx)) {
		const f = raw.fdx;
		const keep = {};
		if (isObj$3(f.attrs)) {
			const a = {};
			for (const [k, v] of Object.entries(f.attrs)) if (typeof v === "string") a[k] = v;
			if (Object.keys(a).length) keep.attrs = a;
		}
		if (str$1(f.raw) && typeof f.rawKey === "string") {
			keep.raw = str$1(f.raw);
			keep.rawKey = f.rawKey;
		}
		if (keep.attrs || keep.raw) b.fdx = keep;
	}
	return b;
}
/** A dual group is only real when it has a left and a right speech next to each other. */
function tidyDual(blocks) {
	const sides = /* @__PURE__ */ new Map();
	for (const b of blocks) if (b.dualGroup && b.dualSide) {
		if (!sides.has(b.dualGroup)) sides.set(b.dualGroup, /* @__PURE__ */ new Set());
		sides.get(b.dualGroup).add(b.dualSide);
	}
	return blocks.map((b) => {
		if (!b.dualGroup) return b;
		const s = sides.get(b.dualGroup);
		if (s && s.size === 2) return b;
		const c = { ...b };
		delete c.dualGroup;
		delete c.dualSide;
		return c;
	});
}
function tidyScript(raw) {
	const p = isObj$3(raw) ? raw : {};
	const title = str$1(p.title) || "Untitled";
	const tpRaw = isObj$3(p.titlePage) ? p.titlePage : {};
	const tp = emptyTitlePage(title);
	for (const k of Object.keys(tp)) if (typeof tpRaw[k] === "string") tp[k] = tpRaw[k];
	const seen = /* @__PURE__ */ new Set();
	let blocks = (Array.isArray(p.blocks) ? p.blocks : []).map((b) => tidyBlock(b, seen)).filter((b) => !!b);
	if (!blocks.length) blocks = [makeBlock("scene", "")];
	blocks = tidyDual(blocks);
	const ids = new Set(blocks.filter((b) => b.type === "scene").map((b) => b.id));
	const scenes = {};
	if (isObj$3(p.scenes)) for (const [rawId, m] of Object.entries(p.scenes)) {
		const id = safeId(rawId);
		if (!ids.has(id) || !isObj$3(m) || scenes[id]) continue;
		const sm = {
			rev: typeof m.rev === "number" ? m.rev : 1,
			updatedAt: str$1(m.updatedAt) || now()
		};
		if (str$1(m.synopsis)) sm.synopsis = str$1(m.synopsis);
		if (str$1(m.color)) sm.color = str$1(m.color);
		if (str$1(m.title)) sm.title = str$1(m.title);
		if (m.status === "idea" || m.status === "draft" || m.status === "done") sm.status = m.status;
		if (str$1(m.beatId)) sm.beatId = str$1(m.beatId);
		if (Array.isArray(m.takes)) {
			const takes = [];
			for (const t of m.takes.filter(isObj$3)) {
				const tb = (Array.isArray(t.blocks) ? t.blocks : []).map((b) => tidyBlock(b, /* @__PURE__ */ new Set())).filter((b) => !!b);
				if (!tb.length) continue;
				const take = {
					id: str$1(t.id) || uid(),
					label: str$1(t.label) || "Take",
					blocks: tb,
					createdAt: str$1(t.createdAt) || now(),
					from: t.from === "conflict" ? "conflict" : "writer"
				};
				if (str$1(t.device)) take.device = str$1(t.device);
				takes.push(take);
			}
			if (takes.length) sm.takes = takes;
		}
		if (Array.isArray(m.shots)) {
			const shots = m.shots.filter(isObj$3).map((x) => {
				const sh = {
					id: str$1(x.id) || uid(),
					framing: str$1(x.framing),
					movement: str$1(x.movement),
					lens: str$1(x.lens),
					note: str$1(x.note)
				};
				if (str$1(x.sketchId)) sh.sketchId = str$1(x.sketchId);
				return sh;
			});
			if (shots.length) sm.shots = shots;
		}
		if (typeof m.timed === "number" && m.timed > 0) sm.timed = Math.round(m.timed);
		if (Array.isArray(m.plots)) {
			const pl = m.plots.filter((x) => typeof x === "string" && !!x);
			if (pl.length) sm.plots = [...new Set(pl)];
		}
		if (Array.isArray(m.items)) {
			const items = m.items.filter(isObj$3).filter((x) => str$1(x.name).trim() && str$1(x.cat)).map((x) => ({
				id: str$1(x.id) || uid(),
				cat: str$1(x.cat),
				name: str$1(x.name).trim()
			}));
			if (items.length) sm.items = items;
		}
		if (Array.isArray(m.links)) {
			const links = m.links.filter(isObj$3).filter((x) => str$1(x.url).trim()).map((x) => ({
				id: str$1(x.id) || uid(),
				url: str$1(x.url).trim(),
				title: str$1(x.title)
			}));
			if (links.length) sm.links = links;
		}
		if (Array.isArray(m.pics)) {
			const pics = m.pics.filter(isObj$3).filter((x) => str$1(x.id)).map((x) => ({
				id: str$1(x.id),
				name: str$1(x.name)
			}));
			if (pics.length) sm.pics = pics;
		}
		scenes[id] = sm;
	}
	const t = now();
	const beats = [];
	const beatIds = /* @__PURE__ */ new Set();
	for (const raw of (Array.isArray(p.beats) ? p.beats : []).filter(isObj$3)) {
		let id = str$1(raw.id);
		if (!id || beatIds.has(id)) id = uid();
		beatIds.add(id);
		const b = {
			id,
			title: str$1(raw.title),
			text: str$1(raw.text),
			rev: typeof raw.rev === "number" ? raw.rev : 1,
			updatedAt: str$1(raw.updatedAt) || t
		};
		if (str$1(raw.color)) b.color = str$1(raw.color);
		if (typeof raw.at === "number" && raw.at >= 0 && raw.at <= 1) b.at = raw.at;
		beats.push(b);
	}
	for (const m of Object.values(scenes)) if (m.beatId && !beatIds.has(m.beatId)) delete m.beatId;
	const revisions = newRevisions();
	if (isObj$3(p.revisions)) {
		const sets = (Array.isArray(p.revisions.sets) ? p.revisions.sets : []).filter(isObj$3).map((x) => ({
			id: str$1(x.id),
			name: str$1(x.name),
			color: str$1(x.color) || "#8FB8E8"
		})).filter((x) => x.id && x.name);
		if (sets.length) revisions.sets = sets;
		const active = str$1(p.revisions.active);
		if (active && revisions.sets.some((x) => x.id === active)) revisions.active = active;
		if (str$1(p.revisions.startedAt)) revisions.startedAt = str$1(p.revisions.startedAt);
	}
	const blockIds = new Set(blocks.map((b) => b.id));
	const pins = [];
	for (const raw of (Array.isArray(p.pins) ? p.pins : []).filter(isObj$3)) if (blockIds.has(safeId(str$1(raw.blockId))) && str$1(raw.sketchId)) pins.push({
		id: str$1(raw.id) || uid(),
		blockId: safeId(str$1(raw.blockId)),
		sketchId: str$1(raw.sketchId),
		rev: typeof raw.rev === "number" ? raw.rev : 1,
		updatedAt: str$1(raw.updatedAt) || t
	});
	const voices = {};
	if (isObj$3(p.voices)) for (const [name, v] of Object.entries(p.voices)) {
		if (!isObj$3(v)) continue;
		const num = (x, d) => typeof x === "number" && x >= .5 && x <= 2 ? x : d;
		voices[name] = {
			pitch: num(v.pitch, 1),
			rate: num(v.rate, 1)
		};
		if (str$1(v.voice)) voices[name].voice = str$1(v.voice);
	}
	const plots = [];
	for (const raw of (Array.isArray(p.plots) ? p.plots : []).filter(isObj$3)) {
		if (!str$1(raw.id) || plots.some((x) => x.id === str$1(raw.id))) continue;
		plots.push({
			id: str$1(raw.id),
			name: str$1(raw.name) || "Story",
			color: str$1(raw.color) || "#5E7285",
			rev: typeof raw.rev === "number" ? raw.rev : 1,
			updatedAt: str$1(raw.updatedAt) || t
		});
	}
	for (const m of Object.values(scenes)) if (m.plots) {
		m.plots = m.plots.filter((id) => plots.some((x) => x.id === id));
		if (!m.plots.length) delete m.plots;
	}
	const cast = {};
	if (isObj$3(p.cast)) for (const [name, c] of Object.entries(p.cast)) {
		if (!isObj$3(c) || !name.trim()) continue;
		const card = {
			role: str$1(c.role),
			age: str$1(c.age),
			job: str$1(c.job),
			goal: str$1(c.goal),
			conflict: str$1(c.conflict),
			voice: str$1(c.voice),
			notes: str$1(c.notes),
			rev: typeof c.rev === "number" ? c.rev : 1,
			updatedAt: str$1(c.updatedAt) || t
		};
		if (c.pinned === true) card.pinned = true;
		if (str$1(c.traits).trim()) card.traits = str$1(c.traits);
		cast[name.trim().toUpperCase()] = card;
	}
	const here = new Set(blocks.map((b) => b.id));
	const bookmarks = [];
	for (const raw of (Array.isArray(p.bookmarks) ? p.bookmarks : []).filter(isObj$3)) {
		if (!str$1(raw.id) || !here.has(safeId(str$1(raw.blockId))) || bookmarks.some((x) => x.id === str$1(raw.id))) continue;
		bookmarks.push({
			id: str$1(raw.id),
			blockId: safeId(str$1(raw.blockId)),
			name: str$1(raw.name) || "Bookmark",
			rev: typeof raw.rev === "number" ? raw.rev : 1,
			updatedAt: str$1(raw.updatedAt) || t
		});
	}
	const s = {
		v: 2,
		id: str$1(p.id) || uid(),
		title,
		titlePage: tp,
		blocks,
		scenes,
		plots,
		cast,
		bookmarks,
		paper: p.paper === "a4" ? "a4" : "letter",
		beats,
		revisions,
		pins,
		voices,
		rev: typeof p.rev === "number" && p.rev > 0 ? Math.floor(p.rev) : 1,
		createdAt: str$1(p.createdAt) || t,
		updatedAt: str$1(p.updatedAt) || t
	};
	const format = tidyFormat(p.format);
	if (format) s.format = format;
	if (isObj$3(p.schedule) && Array.isArray(p.schedule.strips)) {
		const sc = p.schedule, had = /* @__PURE__ */ new Set(), strips = [];
		for (const x of sc.strips.filter(isObj$3)) {
			const id = x.day === true ? str$1(x.id) : safeId(str$1(x.id));
			if (!id || had.has(id) || x.day !== true && !ids.has(id)) continue;
			had.add(id);
			strips.push(x.day === true ? {
				id,
				day: true
			} : { id });
		}
		const days = {};
		if (isObj$3(sc.days)) {
			for (const [id, d] of Object.entries(sc.days)) if (isObj$3(d) && strips.some((x) => x.day && x.id === id)) days[id] = {
				date: str$1(d.date),
				call: str$1(d.call),
				note: str$1(d.note)
			};
		}
		if (strips.length) s.schedule = {
			strips,
			days,
			rev: typeof sc.rev === "number" ? sc.rev : 1,
			updatedAt: str$1(sc.updatedAt) || t
		};
	}
	if (isObj$3(p.places)) {
		const places = {};
		for (const [name, c] of Object.entries(p.places)) {
			if (!isObj$3(c) || !name.trim()) continue;
			places[name.trim().toUpperCase()] = {
				address: str$1(c.address),
				contact: str$1(c.contact),
				access: str$1(c.access),
				hours: str$1(c.hours),
				notes: str$1(c.notes),
				rev: typeof c.rev === "number" ? c.rev : 1,
				updatedAt: str$1(c.updatedAt) || t
			};
		}
		if (Object.keys(places).length) s.places = places;
	}
	if (isObj$3(p.print)) {
		const pr = {};
		if (p.print.contd === true) pr.contd = true;
		if (str$1(p.print.header).trim()) pr.header = str$1(p.print.header);
		if (str$1(p.print.footer).trim()) pr.footer = str$1(p.print.footer);
		if (Object.keys(pr).length) s.print = pr;
	}
	if (isObj$3(p.pitch)) {
		const q = p.pitch;
		const pitch = {
			logline: str$1(q.logline),
			genre: str$1(q.genre),
			tone: str$1(q.tone),
			synopsis: str$1(q.synopsis),
			treatment: str$1(q.treatment),
			rev: typeof q.rev === "number" ? q.rev : 1,
			updatedAt: str$1(q.updatedAt) || t
		};
		if (pitch.logline || pitch.genre || pitch.tone || pitch.synopsis || pitch.treatment) s.pitch = pitch;
	}
	if (str$1(p.orderAt)) s.orderAt = str$1(p.orderAt);
	if (str$1(p.beatTemplate)) s.beatTemplate = str$1(p.beatTemplate);
	if (Array.isArray(p.lockedPages)) s.lockedPages = p.lockedPages.map((x) => typeof x === "string" ? safeId(x) : null);
	if (isObj$3(p.fdx) && isObj$3(p.fdx.rootAttrs)) {
		const f = p.fdx;
		const strs = (v) => Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
		const rootAttrs = {};
		for (const [k, v] of Object.entries(f.rootAttrs)) if (typeof v === "string") rootAttrs[k] = v;
		s.fdx = {
			rootAttrs,
			before: strs(f.before),
			after: strs(f.after)
		};
		if (str$1(f.titleRaw) && typeof f.titleKey === "string") {
			s.fdx.titleRaw = str$1(f.titleRaw);
			s.fdx.titleKey = f.titleKey;
		}
	}
	return s;
}
// src/sync/merge.ts
var emptyLibrary = () => ({
	scripts: [],
	shows: [],
	scratch: [],
	sketches: [],
	deleted: {}
});
/** JSON with the keys in order, so two equal things always give the same text. */
function stable(v) {
	if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
	if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
	const o = v;
	return `{${Object.keys(o).filter((k) => o[k] !== void 0).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(",")}}`;
}
var same = (a, b) => a === b || stable(a) === stable(b);
/** Whether a is the one to keep live: the newer; on a tie the higher rev, then the device id, then the text. */
function wins(a, b, ta, tb) {
	if (a.at !== b.at) return a.at > b.at;
	if (a.rev !== b.rev) return a.rev > b.rev;
	if (a.dev !== b.dev) return a.dev > b.dev;
	return ta() >= tb();
}
var stampOf = (x) => ({
	at: x.updatedAt,
	rev: x.rev,
	dev: x.deviceId ?? ""
});
var newerRow = (a, b) => wins(stampOf(a), stampOf(b), () => stable(a), () => stable(b));
var hhmm = (iso) => iso.replace("T", " ").slice(0, 16);
var short = (s) => {
	const t = s.replace(/\s+/g, " ").trim();
	return t.length > 140 ? `${t.slice(0, 139)}…` : t;
};
/** Three-way merge of a list of things with ids, keeping an order. */
function mergeList(o) {
	const eq = o.same ?? same;
	const A = new Map(o.a.map((t) => [o.id(t), t])), B = new Map(o.b.map((t) => [o.id(t), t]));
	const O = new Map((o.base ?? []).map((t) => [o.id(t), t]));
	const out = /* @__PURE__ */ new Map();
	for (const id of /* @__PURE__ */ new Set([...A.keys(), ...B.keys()])) {
		const a = A.get(id), b = B.get(id), z = O.get(id);
		if (a !== void 0 && b !== void 0) {
			if (eq(a, b)) out.set(id, a);
			else if (z !== void 0 && eq(a, z)) out.set(id, b);
			else if (z !== void 0 && eq(b, z)) out.set(id, a);
			else if (o.aWins(a, b)) {
				out.set(id, a);
				o.lose?.(b, a, "b");
			} else {
				out.set(id, b);
				o.lose?.(a, b, "a");
			}
		} else {
			const one = a ?? b;
			if (z !== void 0 && eq(one, z)) continue;
			out.set(id, one);
		}
	}
	const ia = o.a.map(o.id), ib = o.b.map(o.id), iz = (o.base ?? []).map(o.id);
	const moved = (side) => {
		if (!o.base) return false;
		const inSide = new Set(side), inBase = new Set(iz);
		return iz.filter((x) => inSide.has(x)).join("\n") !== side.filter((x) => inBase.has(x)).join("\n");
	};
	const ma = moved(ia);
	const first = ma !== moved(ib) ? ma : o.aOrder;
	const lead = first ? ia : ib, rest = first ? ib : ia;
	const order = lead.filter((x) => out.has(x));
	const placed = new Set(order);
	let after = null;
	for (const x of rest) {
		if (!out.has(x)) continue;
		if (placed.has(x)) {
			after = x;
			continue;
		}
		const at = after === null ? 0 : order.indexOf(after) + 1;
		order.splice(at, 0, x);
		placed.add(x);
		after = x;
	}
	return order.map((x) => out.get(x));
}
/** Three-way pick of one value. */
function pick3(base, a, b, hasBase, aNewer, lose) {
	if (same(a, b)) return a;
	if (hasBase && same(a, base)) return b;
	if (hasBase && same(b, base)) return a;
	if (aNewer) {
		lose?.(b, "b");
		return a;
	}
	lose?.(a, "a");
	return b;
}
/** A script as its opening (whatever stands before the first heading, id "") and its scenes. */
function units(blocks) {
	const out = [];
	for (const b of blocks) {
		if (b.type === "scene" || !out.length) out.push({
			id: b.type === "scene" ? b.id : "",
			blocks: []
		});
		out[out.length - 1].blocks.push(b);
	}
	return out;
}
var unitStamp = (u) => {
	let top = u.blocks[0];
	for (const b of u.blocks) if (b.updatedAt > top.updatedAt) top = b;
	return {
		at: top.updatedAt,
		rev: u.blocks.reduce((n, b) => n + b.rev, 0),
		dev: top.deviceId
	};
};
/**
* Everything the writer put into these lines (words, kept wordings, colours, marks), without the
* ids and edit stamps: two versions that give the same need no kept copy.
*/
var reads = (blocks) => stable(blocks.map((b) => ({
	...b,
	id: "",
	rev: 0,
	updatedAt: "",
	deviceId: "",
	dualGroup: b.dualGroup ? "x" : void 0,
	takes: b.takes?.map((t) => t.text)
})));
var plainText = (blocks) => blocks.map((b) => b.text).join("\n");
/** A copy that can live beside the originals: the heading keeps its id (it names the scene), the rest get new ones. */
var copyBlocks = (blocks) => blocks.map((b, i) => i === 0 && b.type === "scene" ? { ...b } : {
	...b,
	id: uid()
});
var SCALARS = [
	"title",
	"titlePage",
	"paper",
	"format",
	"lockedPages",
	"beatTemplate",
	"revisions",
	"fdx",
	"schedule",
	"print",
	"pitch"
];
var bare = (m) => {
	const c = { ...m };
	delete c.takes;
	delete c.rev;
	delete c.updatedAt;
	return c;
};
var content = (s) => stable({
	...s,
	rev: 0,
	updatedAt: "",
	orderAt: void 0
});
/**
* Merges this device's copy of a script (mine) with another (theirs). `base` is the script as it
* stood when the two last agreed, or null when they never did.
*/
function mergeScript(base, mine, theirs, ctx) {
	const kept = [];
	const who = (side) => side === "a" ? ctx.mine : ctx.theirs;
	const keep = (k) => kept.push({
		id: `${ctx.at}_${mine.id}_${k.thingId || k.kind}${kept.length ? `_${kept.length}` : ""}`,
		at: ctx.at,
		scriptId: mine.id,
		...k
	});
	const mineNewer = wins(stampOf(mine), stampOf(theirs), () => content(mine), () => content(theirs));
	const baseUnits = base ? units(base.blocks) : void 0;
	const lineMerge = (z, a, b) => {
		if (!z) return null;
		let clash = false;
		const aOrder = wins(unitStamp(a), unitStamp(b), () => plainText(a.blocks), () => plainText(b.blocks));
		const blocks = mergeList({
			base: z.blocks,
			a: a.blocks,
			b: b.blocks,
			id: (x) => x.id,
			aWins: () => true,
			lose: () => {
				clash = true;
			},
			aOrder
		});
		const inA = new Set(a.blocks.map((x) => x.id)), inB = new Set(b.blocks.map((x) => x.id));
		if (blocks.some((x) => !inA.has(x.id) || !inB.has(x.id)) && z.blocks.some((x) => (!inA.has(x.id) || !inB.has(x.id)) && blocks.some((y) => y.id === x.id))) clash = true;
		if (clash || !blocks.length || a.id && blocks[0].id !== a.id) return null;
		return {
			id: a.id,
			blocks
		};
	};
	const mergedLines = /* @__PURE__ */ new Map();
	if (baseUnits) {
		const A = new Map(units(mine.blocks).map((u) => [u.id, u])), Z = new Map(baseUnits.map((u) => [u.id, u]));
		for (const b of units(theirs.blocks)) {
			const a = A.get(b.id), z = Z.get(b.id);
			if (!a || !z || same(a.blocks, b.blocks) || same(a.blocks, z.blocks) || same(b.blocks, z.blocks)) continue;
			const m = lineMerge(z, a, b);
			if (m) mergedLines.set(b.id, m);
		}
	}
	const sideUnits = (blocks) => units(blocks).map((u) => mergedLines.get(u.id) ?? u);
	const conflictTakes = /* @__PURE__ */ new Map();
	const merged = mergeList({
		base: baseUnits,
		a: sideUnits(mine.blocks),
		b: sideUnits(theirs.blocks),
		id: (u) => u.id,
		same: (x, y) => same(x.blocks, y.blocks),
		aWins: (a, b) => wins(unitStamp(a), unitStamp(b), () => plainText(a.blocks), () => plainText(b.blocks)),
		lose: (loser, winner, side) => {
			if (reads(loser.blocks) === reads(winner.blocks)) return;
			const label = `Conflict backup — ${who(side)} ${hhmm(ctx.at)}`;
			const blocks = copyBlocks(loser.blocks);
			if (loser.id) conflictTakes.set(loser.id, {
				id: uid(),
				label,
				blocks,
				createdAt: ctx.at,
				from: "conflict",
				device: who(side)
			});
			keep({
				kind: loser.id ? "scene" : "opening",
				thingId: loser.id,
				device: who(side),
				label,
				text: short(plainText(loser.blocks)),
				blocks
			});
		},
		aOrder: (mine.orderAt ?? mine.updatedAt) >= (theirs.orderAt ?? theirs.updatedAt)
	});
	merged.sort((x, y) => x.id === "" ? -1 : y.id === "" ? 1 : 0);
	const headings = new Set(merged.map((u) => u.id));
	const seen = /* @__PURE__ */ new Set();
	const blocks = [];
	for (const u of merged) u.blocks.forEach((b, k) => {
		const isHead = k === 0 && b.id === u.id;
		blocks.push(seen.has(b.id) || !isHead && headings.has(b.id) ? {
			...b,
			id: uid()
		} : b);
		if (isHead || !headings.has(b.id)) seen.add(b.id);
	});
	const sceneIds = new Set(blocks.filter((b) => b.type === "scene").map((b) => b.id));
	const scenes = {};
	for (const id of /* @__PURE__ */ new Set([
		...Object.keys(mine.scenes),
		...Object.keys(theirs.scenes),
		...conflictTakes.keys()
	])) {
		if (!sceneIds.has(id)) {
			const z = base?.scenes[id];
			for (const [m, side] of [[mine.scenes[id], "a"], [theirs.scenes[id], "b"]]) {
				if (!m || z && same(m, z)) continue;
				for (const t of m.takes ?? []) if (!z?.takes?.some((x) => x.id === t.id)) keep({
					kind: "scene",
					thingId: id,
					device: who(side),
					label: `${t.label} — take of a deleted scene`,
					text: short(plainText(t.blocks)),
					blocks: t.blocks
				});
				if (Object.keys(bare(m)).length && !(z && same(bare(m), bare(z)))) keep({
					kind: "card",
					thingId: id,
					device: who(side),
					label: `Card of a deleted scene — ${who(side)} ${hhmm(ctx.at)}`,
					text: short(m.synopsis ?? m.title ?? stable(bare(m))),
					value: bare(m)
				});
			}
			continue;
		}
		const a = mine.scenes[id], b = theirs.scenes[id], z = base?.scenes[id];
		let m;
		if (a && b) {
			const aNew = wins({
				at: a.updatedAt,
				rev: a.rev,
				dev: ""
			}, {
				at: b.updatedAt,
				rev: b.rev,
				dev: ""
			}, () => stable(a), () => stable(b));
			const fields = pick3(z ? bare(z) : void 0, bare(a), bare(b), !!z, aNew, (loser, side) => {
				keep({
					kind: "card",
					thingId: id,
					device: who(side),
					label: `Scene card — ${who(side)} ${hhmm(ctx.at)}`,
					text: short(stable(loser)),
					value: loser
				});
			});
			const takes = mergeList({
				base: z?.takes,
				a: a.takes ?? [],
				b: b.takes ?? [],
				id: (t) => t.id,
				aWins: () => aNew,
				aOrder: aNew
			});
			const top = aNew ? a : b;
			m = {
				...fields,
				rev: Math.max(a.rev, b.rev),
				updatedAt: top.updatedAt
			};
			if (takes.length) m.takes = takes;
			if (!same(m, a) && !same(m, b)) {
				m.rev += 1;
				m.updatedAt = ctx.at;
			}
		} else m = a ?? b;
		const extra = conflictTakes.get(id);
		if (extra) {
			const have = m?.takes ?? [];
			if (!have.some((t) => reads(t.blocks) === reads(extra.blocks))) m = {
				...m ?? {
					rev: 0,
					updatedAt: ""
				},
				takes: [...have, extra],
				rev: (m?.rev ?? 0) + 1,
				updatedAt: ctx.at
			};
		}
		if (m) scenes[id] = m;
	}
	const beats = mergeList({
		base: base?.beats,
		a: mine.beats,
		b: theirs.beats,
		id: (x) => x.id,
		aWins: newerRow,
		aOrder: mineNewer,
		lose: (loser, _w, side) => keep({
			kind: "beat",
			thingId: loser.id,
			device: who(side),
			label: `Beat — ${who(side)} ${hhmm(ctx.at)}`,
			text: short(`${loser.title} ${loser.text}`),
			value: loser
		})
	});
	const plots = mergeList({
		base: base?.plots,
		a: mine.plots,
		b: theirs.plots,
		id: (x) => x.id,
		aWins: newerRow,
		aOrder: mineNewer,
		lose: (loser, _w, side) => keep({
			kind: "details",
			thingId: `plot-${loser.id}`,
			device: who(side),
			label: `Plotline — ${who(side)} ${hhmm(ctx.at)}`,
			text: loser.name,
			value: { plot: loser }
		})
	});
	const blockIds = new Set(blocks.map((b) => b.id));
	const pins = mergeList({
		base: base?.pins,
		a: mine.pins,
		b: theirs.pins,
		id: (x) => x.id,
		aWins: newerRow,
		aOrder: mineNewer,
		lose: (loser, _w, side) => keep({
			kind: "pin",
			thingId: loser.id,
			device: who(side),
			label: `Margin ink — ${who(side)} ${hhmm(ctx.at)}`,
			text: "A drawn note",
			value: loser
		})
	}).filter((p) => blockIds.has(p.blockId));
	const bookmarks = mergeList({
		base: base?.bookmarks,
		a: mine.bookmarks ?? [],
		b: theirs.bookmarks ?? [],
		id: (x) => x.id,
		aWins: newerRow,
		aOrder: mineNewer,
		lose: () => {}
	}).filter((p) => blockIds.has(p.blockId));
	const lost = {};
	let loserSide = "b";
	const out = {
		...mineNewer ? mine : theirs,
		blocks,
		scenes,
		beats,
		pins,
		plots,
		bookmarks
	};
	for (const k of SCALARS) {
		const v = pick3(base?.[k], mine[k], theirs[k], !!base, mineNewer, (loser, side) => {
			lost[k] = loser ?? null;
			loserSide = side;
		});
		const o = out;
		if (v === void 0) delete o[k];
		else o[k] = v;
	}
	const voices = {};
	for (const name of /* @__PURE__ */ new Set([...Object.keys(mine.voices), ...Object.keys(theirs.voices)])) {
		const a = mine.voices[name], b = theirs.voices[name], z = base?.voices?.[name];
		const v = !a || !b ? z && same(a ?? b, z) ? void 0 : a ?? b : pick3(z, a, b, !!z, mineNewer, (loser, side) => {
			lost[`voice of ${name || "the narrator"}`] = loser;
			loserSide = side;
		});
		if (v) voices[name] = v;
	}
	out.voices = voices;
	const cast = {};
	for (const name of /* @__PURE__ */ new Set([...Object.keys(mine.cast), ...Object.keys(theirs.cast)])) {
		const a = mine.cast[name], b = theirs.cast[name], z = base?.cast?.[name];
		const v = !a || !b ? z && same(a ?? b, z) ? void 0 : a ?? b : pick3(z, a, b, !!z, newerRow(a, b), (loser, side) => keep({
			kind: "details",
			thingId: `cast-${name}`,
			device: who(side),
			label: `Character card: ${name} — ${who(side)} ${hhmm(ctx.at)}`,
			text: short([
				loser.role,
				loser.goal,
				loser.notes
			].filter(Boolean).join(" · ")),
			value: { cast: { [name]: loser } }
		}));
		if (v) cast[name] = v;
	}
	out.cast = cast;
	const places = {};
	for (const name of /* @__PURE__ */ new Set([...Object.keys(mine.places ?? {}), ...Object.keys(theirs.places ?? {})])) {
		const a = mine.places?.[name], b = theirs.places?.[name], z = base?.places?.[name];
		const v = !a || !b ? z && same(a ?? b, z) ? void 0 : a ?? b : pick3(z, a, b, !!z, newerRow(a, b), (loser, side) => keep({
			kind: "details",
			thingId: `place-${name}`,
			device: who(side),
			label: `Location card: ${name} — ${who(side)} ${hhmm(ctx.at)}`,
			text: short([
				loser.address,
				loser.contact,
				loser.notes
			].filter(Boolean).join(" · ")),
			value: { places: { [name]: loser } }
		}));
		if (v) places[name] = v;
	}
	if (Object.keys(places).length) out.places = places;
	else delete out.places;
	if (Object.keys(lost).length) keep({
		kind: "details",
		thingId: "details",
		device: who(loserSide),
		label: `Script details — ${who(loserSide)} ${hhmm(ctx.at)}`,
		text: short(Object.keys(lost).join(", ")),
		value: lost
	});
	out.createdAt = mine.createdAt < theirs.createdAt ? mine.createdAt : theirs.createdAt;
	const text = content(out);
	const from = text === content(mine) ? mine : text === content(theirs) ? theirs : null;
	if (from) {
		out.rev = from.rev;
		out.updatedAt = from.updatedAt;
	} else {
		out.rev = Math.max(mine.rev, theirs.rev) + 1;
		out.updatedAt = ctx.at;
	}
	const orderAt = [mine.orderAt, theirs.orderAt].filter((x) => !!x).sort().pop();
	if (orderAt) out.orderAt = orderAt;
	else delete out.orderAt;
	return {
		script: out,
		kept
	};
}
/** A row deleted on one side and edited on the other stays; two different edits keep the newer and report the other. */
function mergeRows(base, a, b, lose, both) {
	const O = new Map((base ?? []).map((r) => [r.id, r]));
	const B = new Map(b.map((r) => [r.id, r]));
	const out = [];
	const done = /* @__PURE__ */ new Set();
	for (const x of a) {
		done.add(x.id);
		const y = B.get(x.id), z = O.get(x.id);
		if (!y || same(x, y)) out.push(x);
		else if (z && same(x, z)) out.push(y);
		else if (z && same(y, z)) out.push(x);
		else if (!!x.deleted !== !!y.deleted) out.push(x.deleted ? y : x);
		else if (x.deleted) out.push(x);
		else if (both) out.push(both(z, x, y));
		else if (newerRow(x, y)) {
			out.push(x);
			lose(y, "b");
		} else {
			out.push(y);
			lose(x, "a");
		}
	}
	for (const y of b) if (!done.has(y.id)) out.push(y);
	return out;
}
function mergeShow(base, mine, theirs, ctx, kept) {
	const who = (side) => side === "a" ? ctx.mine : ctx.theirs;
	const mineNewer = newerRow(mine, theirs);
	const title = pick3(base?.title, mine.title, theirs.title, !!base, mineNewer, (loser, side) => kept.push({
		id: `${ctx.at}_${mine.id}_title`,
		at: ctx.at,
		kind: "show",
		showId: mine.id,
		thingId: mine.id,
		device: who(side),
		label: `Series name — ${who(side)} ${hhmm(ctx.at)}`,
		text: loser,
		value: loser
	}));
	const episodes = mergeList({
		base: base?.episodes,
		a: mine.episodes,
		b: theirs.episodes,
		id: (e) => e.scriptId,
		aWins: () => mineNewer,
		aOrder: mineNewer
	});
	const bible = mergeList({
		base: base?.bible,
		a: mine.bible,
		b: theirs.bible,
		id: (e) => e.id,
		aWins: newerRow,
		aOrder: mineNewer,
		lose: (loser, _w, side) => kept.push({
			id: `${ctx.at}_${mine.id}_${loser.id}`,
			at: ctx.at,
			kind: "entry",
			showId: mine.id,
			thingId: loser.id,
			device: who(side),
			label: `Bible: ${loser.name} — ${who(side)} ${hhmm(ctx.at)}`,
			text: short(loser.text),
			value: loser
		})
	});
	const out = {
		...mineNewer ? mine : theirs,
		title,
		episodes,
		bible,
		createdAt: mine.createdAt < theirs.createdAt ? mine.createdAt : theirs.createdAt
	};
	const body = (s) => stable({
		...s,
		rev: 0,
		updatedAt: ""
	});
	const from = body(out) === body(mine) ? mine : body(out) === body(theirs) ? theirs : null;
	if (from) {
		out.rev = from.rev;
		out.updatedAt = from.updatedAt;
	} else {
		out.rev = Math.max(mine.rev, theirs.rev) + 1;
		out.updatedAt = ctx.at;
	}
	return out;
}
var unchanged = (x, z) => x.rev === z.rev && x.updatedAt === z.updatedAt;
/**
* Merges this device's whole library with another copy of it. `base` is the library as both sides
* had it after the last sync, or null for a first sync or a backup file.
*/
function mergeLibrary(base, mine, theirs, ctx) {
	const kept = [];
	const who = (side) => side === "a" ? ctx.mine : ctx.theirs;
	const O = new Map((base?.scripts ?? []).map((s) => [s.id, s]));
	const B = new Map(theirs.scripts.map((s) => [s.id, s]));
	const scripts = [];
	const deleted = {};
	/** A script one side no longer has. Gone for good only if the other side left it as it was. */
	const lone = (s, side) => {
		const z = O.get(s.id);
		if (!z || !unchanged(s, z)) {
			scripts.push(s);
			return;
		}
		const gone = (side === "a" ? theirs : mine).deleted[s.id] ?? ctx.at;
		deleted[s.id] = gone;
		if (side === "a") kept.push({
			id: `${ctx.at}_${s.id}_script`,
			at: ctx.at,
			kind: "script",
			scriptId: s.id,
			thingId: s.id,
			device: ctx.mine,
			label: `Deleted on ${ctx.theirs}: ${s.title}`,
			text: short(plainText(s.blocks.slice(0, 6))),
			value: s
		});
	};
	const seen = /* @__PURE__ */ new Set();
	for (const a of mine.scripts) {
		seen.add(a.id);
		const b = B.get(a.id);
		if (!b) {
			lone(a, "a");
			continue;
		}
		if (same(a, b)) {
			scripts.push(a);
			continue;
		}
		const r = mergeScript(O.get(a.id) ?? null, a, b, ctx);
		scripts.push(r.script);
		kept.push(...r.kept);
	}
	for (const b of theirs.scripts) if (!seen.has(b.id)) lone(b, "b");
	const have = new Set(scripts.map((s) => s.id));
	for (const [id, at] of [...Object.entries(mine.deleted), ...Object.entries(theirs.deleted)]) if (!have.has(id) && !(deleted[id] > at)) deleted[id] = at;
	return {
		library: {
			scripts,
			shows: mergeRows(base?.shows, mine.shows, theirs.shows, () => {}, (z, a, b) => mergeShow(z, a, b, ctx, kept)),
			scratch: mergeRows(base?.scratch, mine.scratch, theirs.scratch, (loser, side) => kept.push({
				id: `${ctx.at}_note_${loser.id}`,
				at: ctx.at,
				kind: "note",
				thingId: loser.id,
				device: who(side),
				label: `Scratchpad note — ${who(side)} ${hhmm(ctx.at)}`,
				text: short(loser.text) || "A drawn note",
				value: loser
			})),
			sketches: mergeRows(base?.sketches, mine.sketches, theirs.sketches, (loser, side) => kept.push({
				id: `${ctx.at}_sketch_${loser.id}`,
				at: ctx.at,
				kind: "sketch",
				thingId: loser.id,
				device: who(side),
				label: `Drawing — ${who(side)} ${hhmm(ctx.at)}`,
				text: "A drawing",
				value: loser
			})),
			deleted
		},
		kept
	};
}
// src/features/research.ts
/** A picture read from a backup file, trusted only as far as its shape goes. */
function tidyPicture(raw) {
	if (typeof raw !== "object" || raw === null) return null;
	const r = raw;
	if (typeof r.id !== "string" || !r.id || typeof r.data !== "string" || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(r.data)) return null;
	return {
		id: r.id,
		scriptId: typeof r.scriptId === "string" ? r.scriptId : "",
		sceneId: typeof r.sceneId === "string" ? r.sceneId : "",
		w: typeof r.w === "number" ? r.w : 0,
		h: typeof r.h === "number" ? r.h : 0,
		data: r.data,
		at: typeof r.at === "string" ? r.at : ""
	};
}
// src/sync/legacy.ts
var isObj$2 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var str = (v) => typeof v === "string" ? v : "";
var arr = (v) => Array.isArray(v) ? v.filter(isObj$2) : [];
var iso = (ms) => new Date(typeof ms === "number" && ms > 0 ? ms : 0).toISOString();
var DEVICE = "old-app";
var TYPES = {
	scene: "scene",
	action: "action",
	character: "character",
	paren: "paren",
	dialogue: "dialogue",
	transition: "transition",
	note: "note",
	section: "section",
	synopsis: "synopsis"
};
var COLORS = {
	terra: "#C2664A",
	sage: "#7C9A82",
	slate: "#5E7285",
	ochre: "#C9A24B",
	plum: "#8E6C8A",
	teal: "#5E7285"
};
var CARD_FIELDS = [
	["role", "Role"],
	["age", "Age"],
	["job", "Job"],
	["goal", "Goal"],
	["conflict", "Key conflict"],
	["voice", "Voice"],
	["notes", "Notes"]
];
var legacyScriptId = (old) => `legacy-${old}`;
var legacyShowId = (old) => `legacy-show-${old}`;
function cardText(card) {
	return CARD_FIELDS.map(([k, label]) => str(card[k]).trim() ? `${label}: ${str(card[k]).trim()}` : "").filter(Boolean).join("\n");
}
/** One old script. Answers the script and what the new app keeps elsewhere: scratchpad notes and character cards. */
function fromLegacyScript(raw) {
	if (!isObj$2(raw) || !str(raw.id) || !Array.isArray(raw.blocks)) return null;
	const at = iso(raw.saved || raw.made);
	const blocks = [];
	const old = arr(raw.blocks);
	const speechStart = (k) => {
		let i = k - 1;
		while (i >= 0 && TYPES[str(old[i].t)] !== "character" && ["paren", "dialogue"].includes(str(old[i].t))) i--;
		return i >= 0 && str(old[i].t) === "character" ? i : -1;
	};
	const side = /* @__PURE__ */ new Map();
	old.forEach((b, k) => {
		if (str(b.t) !== "character" || !b.d) return;
		const left = speechStart(k);
		if (left < 0 || side.has(left)) return;
		const g = `dual-${str(b.id) || k}`;
		for (let i = left; i < k; i++) side.set(i, {
			g,
			s: "L"
		});
		for (let i = k; i < old.length && (i === k || ["paren", "dialogue"].includes(str(old[i].t))); i++) side.set(i, {
			g,
			s: "R"
		});
	});
	old.forEach((b, k) => {
		const type = TYPES[str(b.t)] ?? "action";
		const nb = {
			id: str(b.id) || `b${k}`,
			type,
			text: str(b.x),
			rev: 1,
			updatedAt: at,
			deviceId: DEVICE
		};
		if (type === "scene" && str(b.n)) nb.sceneNumber = str(b.n);
		if (typeof b.rv === "number" && b.rv >= 1 && b.rv <= 8) nb.revisionSetId = String(b.rv);
		const d = side.get(k);
		if (d) {
			nb.dualGroup = d.g;
			nb.dualSide = d.s;
		}
		blocks.push(nb);
	});
	const beats = arr(raw.beats).filter((b) => str(b.id)).map((b) => {
		const beat = {
			id: str(b.id),
			title: str(b.t) || "Beat",
			text: str(b.d),
			rev: 1,
			updatedAt: at
		};
		if (COLORS[str(b.c)]) beat.color = COLORS[str(b.c)];
		return beat;
	});
	const beatIds = new Set(beats.map((b) => b.id));
	const plots = new Map(arr(raw.plots).map((p) => [str(p.id), p]));
	const scenes = {};
	if (isObj$2(raw.sm)) for (const [id, m] of Object.entries(raw.sm)) {
		if (!isObj$2(m)) continue;
		const sm = {
			rev: 1,
			updatedAt: at
		};
		const st = str(m.st);
		if (st === "idea" || st === "draft" || st === "done") sm.status = st;
		else if (st === "polish") sm.status = "draft";
		if (beatIds.has(str(m.beat))) sm.beatId = str(m.beat);
		const pl = (Array.isArray(m.pl) ? m.pl : []).map(str).filter((x) => plots.has(x));
		if (pl.length) sm.plots = pl;
		const shots = arr(m.shots).map((s, k) => ({
			id: str(s.id) || `sh${k}`,
			framing: str(s.k),
			movement: "",
			lens: "",
			note: [str(s.x), str(s.snd) && `${str(s.snd)}: ${str(s.sx)}`].filter(Boolean).join(" · ")
		}));
		if (shots.length) sm.shots = shots;
		if (Object.keys(sm).length > 2) scenes[id] = sm;
	}
	const tp = isObj$2(raw.tp) ? raw.tp : {};
	const title = str(raw.title) || "Untitled";
	const script = tidyScript({
		v: 2,
		id: legacyScriptId(str(raw.id)),
		title,
		titlePage: {
			title: str(tp.title) || title,
			credit: str(tp.credit),
			author: str(tp.author),
			source: str(tp.source),
			draft: str(tp.draft),
			contact: str(tp.contact)
		},
		blocks,
		scenes,
		paper: "letter",
		beats,
		revisions: newRevisions(),
		pins: [],
		voices: {},
		plots: [...plots.values()].map((p) => ({
			id: str(p.id),
			name: str(p.name) || "Story",
			color: COLORS[str(p.c)] ?? COLORS.slate,
			rev: 1,
			updatedAt: at
		})),
		cast: Object.fromEntries((isObj$2(raw.chars) ? Object.entries(raw.chars) : []).filter(([, c]) => isObj$2(c)).map(([name, c]) => {
			const o = c;
			const card = {
				role: str(o.role),
				age: str(o.age),
				job: str(o.job),
				goal: str(o.goal),
				conflict: str(o.conflict),
				voice: str(o.voice),
				notes: str(o.notes),
				rev: 1,
				updatedAt: at
			};
			if (Array.isArray(raw.pins) && raw.pins.includes(name)) card.pinned = true;
			return [name, card];
		})),
		rev: 1,
		createdAt: iso(raw.made || raw.saved),
		updatedAt: at,
		...isObj$2(raw.fdxAttrs) ? { fdx: {
			rootAttrs: raw.fdxAttrs,
			before: [],
			after: str(raw.fdxKeep).trim() ? [str(raw.fdxKeep).trim()] : []
		} } : {}
	});
	const notes = arr(raw.scratch).filter((n) => str(n.x).trim()).map((n, k) => ({
		id: `legacy-${str(raw.id)}-${str(n.id) || k}`,
		text: str(n.x),
		createdAt: iso(n.at),
		rev: 1,
		updatedAt: iso(n.at)
	}));
	const cards = isObj$2(raw.chars) ? Object.entries(raw.chars).filter(([, c]) => isObj$2(c) && cardText(c)).map(([name, c]) => ({
		name,
		text: cardText(c)
	})) : [];
	const sh = isObj$2(raw.show) && str(raw.show.id) ? {
		id: str(raw.show.id),
		s: +raw.show.s || 1,
		e: +raw.show.e || 1
	} : null;
	if (str(raw.logline).trim()) notes.push({
		id: `legacy-${str(raw.id)}-logline`,
		text: `${title} — logline: ${str(raw.logline).trim()}`,
		createdAt: at,
		rev: 1,
		updatedAt: at
	});
	return {
		script,
		notes,
		cards,
		show: sh
	};
}
/** Everything the old app held: its scripts (`projects`) and its series (`shows`). */
function fromLegacy(projects, oldShows) {
	const lib = emptyLibrary();
	const shows = /* @__PURE__ */ new Map();
	for (const raw of oldShows) {
		if (!isObj$2(raw) || !str(raw.id)) continue;
		const at = iso(raw.made);
		const bible = [];
		if (isObj$2(raw.chars)) {
			for (const [name, c] of Object.entries(raw.chars)) if (isObj$2(c) && cardText(c)) bible.push({
				id: `c-${name}`,
				kind: "character",
				name,
				text: cardText(c),
				rev: 1,
				updatedAt: at
			});
		}
		for (const f of arr(raw.facts)) if (str(f.x).trim()) bible.push({
			id: `f-${str(f.id)}`,
			kind: "fact",
			name: str(f.who) || "Fact",
			text: str(f.x),
			rev: 1,
			updatedAt: at
		});
		if (isObj$2(raw.rel)) {
			for (const [pair, text] of Object.entries(raw.rel)) if (str(text).trim()) bible.push({
				id: `r-${pair}`,
				kind: "relation",
				name: pair.replace("|", " and "),
				text: str(text),
				rev: 1,
				updatedAt: at
			});
		}
		shows.set(str(raw.id), {
			id: legacyShowId(str(raw.id)),
			title: str(raw.name) || "Untitled series",
			episodes: [],
			bible,
			rev: 1,
			createdAt: at,
			updatedAt: at
		});
	}
	const eps = [];
	for (const raw of projects) {
		const r = fromLegacyScript(raw);
		if (!r) continue;
		lib.scripts.push(r.script);
		lib.scratch.push(...r.notes);
		const show = r.show ? shows.get(r.show.id) : void 0;
		if (show && r.show) {
			eps.push({
				show: r.show.id,
				s: r.show.s,
				e: r.show.e,
				id: r.script.id
			});
			for (const c of r.cards) if (!show.bible.some((b) => b.kind === "character" && b.name === c.name)) show.bible.push({
				id: `c-${c.name}`,
				kind: "character",
				name: c.name,
				text: c.text,
				rev: 1,
				updatedAt: show.updatedAt
			});
		}
	}
	eps.sort((a, b) => a.s - b.s || a.e - b.e);
	for (const e of eps) shows.get(e.show).episodes.push({
		scriptId: e.id,
		code: `${e.s}${String(e.e).padStart(2, "0")}`,
		status: "draft"
	});
	lib.shows = [...shows.values()];
	return lib;
}
// src/sync/backup.ts
var ITER = 31e4;
var isObj$1 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
function b64(u8) {
	let s = "";
	for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768));
	return btoa(s);
}
function unb64(s) {
	const bin = atob(s), u8 = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
	return u8;
}
async function key(password, salt, iter) {
	const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
	return crypto.subtle.deriveKey({
		name: "PBKDF2",
		salt,
		iterations: iter,
		hash: "SHA-256"
	}, base, {
		name: "AES-GCM",
		length: 256
	}, false, ["encrypt", "decrypt"]);
}
/** A library read from outside is trusted only as far as its shape goes. */
function tidyLibrary(raw) {
	const lib = emptyLibrary();
	if (!isObj$1(raw)) return lib;
	const rows = (v) => Array.isArray(v) ? v.filter((x) => isObj$1(x) && typeof x.id === "string" && typeof x.rev === "number" && typeof x.updatedAt === "string") : [];
	lib.scripts = (Array.isArray(raw.scripts) ? raw.scripts : []).filter((s) => isObj$1(s) && typeof s.id === "string" && Array.isArray(s.blocks)).map(tidyScript);
	lib.shows = rows(raw.shows).filter((s) => Array.isArray(s.episodes) && Array.isArray(s.bible));
	lib.scratch = rows(raw.scratch).filter((n) => typeof n.text === "string");
	lib.sketches = rows(raw.sketches).filter((s) => Array.isArray(s.strokes));
	if (isObj$1(raw.deleted)) {
		for (const [id, at] of Object.entries(raw.deleted)) if (typeof at === "string") lib.deleted[id] = at;
	}
	return lib;
}
/** The text of a backup file. With a password it is locked: unreadable without it, and there is no way to reset it. */
async function makeBackup(library, device, at, password, pictures = []) {
	const plain = JSON.stringify({
		app: "scriptwright",
		kind: "backup",
		v: 2,
		at,
		device,
		library,
		...pictures.length ? { pictures } : {}
	});
	if (!password) return plain;
	const salt = crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(16)), iv = crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(12));
	const data = await crypto.subtle.encrypt({
		name: "AES-GCM",
		iv
	}, await key(password, salt, ITER), new TextEncoder().encode(plain));
	return JSON.stringify({
		app: "scriptwright",
		kind: "locked-backup",
		v: 2,
		kdf: "PBKDF2-SHA256",
		iter: ITER,
		cipher: "AES-GCM-256",
		salt: b64(salt),
		iv: b64(iv),
		at,
		data: b64(new Uint8Array(data))
	});
}
var sealed = (j) => (j.kind === "locked-backup" || j.scriptwright === "sealed") && typeof j.data === "string";
/** Whether a file's text looks like a backup of this app or the first one (locked or not). */
function isBackup(text) {
	if (!/^\s*\{/.test(text.slice(0, 20))) return false;
	try {
		const j = JSON.parse(text);
		return isObj$1(j) && (sealed(j) || j.app === "scriptwright" && j.kind === "backup" || j.scriptwright === 1 && Array.isArray(j.projects));
	} catch {
		return false;
	}
}
/**
* Reads a backup. Throws Error('locked') when it needs a password and none was given,
* Error('wrong') for a wrong password (or a damaged locked file), Error('bad') for anything else.
*/
async function readBackup(text, password) {
	let j;
	try {
		j = JSON.parse(text);
	} catch {
		throw new Error("bad");
	}
	if (!isObj$1(j)) throw new Error("bad");
	if (sealed(j)) {
		if (!password) throw new Error("locked");
		let plain;
		try {
			const iter = Math.max(1e3, Math.min(5e6, Number(j.iter) || ITER));
			const pt = await crypto.subtle.decrypt({
				name: "AES-GCM",
				iv: unb64(String(j.iv))
			}, await key(password, unb64(String(j.salt)), iter), unb64(String(j.data)));
			plain = new TextDecoder().decode(pt);
		} catch {
			throw new Error("wrong");
		}
		return readBackup(plain);
	}
	if (j.app === "scriptwright" && j.kind === "backup") return {
		library: tidyLibrary(j.library),
		device: typeof j.device === "string" && j.device ? j.device : "Backup file",
		old: false,
		pictures: (Array.isArray(j.pictures) ? j.pictures : []).map(tidyPicture).filter((p) => !!p)
	};
	if (j.scriptwright === 1 && Array.isArray(j.projects)) return {
		library: fromLegacy(j.projects, Array.isArray(j.shows) ? j.shows : []),
		device: "Old backup",
		old: true,
		pictures: []
	};
	throw new Error("bad");
}
// src/sync/github.ts
var HubError = class extends Error {
	problem;
	status;
	constructor(problem, status = 0) {
		super(problem);
		this.problem = problem;
		this.status = status;
	}
};
var isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var s = (v) => typeof v === "string" ? v : "";
var utf8 = (text) => new TextEncoder().encode(text);
function toBase64(text) {
	const u8 = utf8(text);
	let bin = "";
	for (let i = 0; i < u8.length; i += 32768) bin += String.fromCharCode(...u8.subarray(i, i + 32768));
	return btoa(bin);
}
function fromBase64(b64) {
	const bin = atob(b64.replace(/\s/g, "")), u8 = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
	return new TextDecoder().decode(u8);
}
/** The id git gives a file with this text, so unchanged files are known without downloading them. */
async function blobSha(text) {
	const body = utf8(text), head = utf8(`blob ${body.length}\0`);
	const all = new Uint8Array(head.length + body.length);
	all.set(head);
	all.set(body, head.length);
	return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1", all)), (x) => x.toString(16).padStart(2, "0")).join("");
}
var Hub = class {
	name;
	token;
	fetcher;
	api;
	branch = "";
	constructor(name, token, fetcher, api = "https://api.github.com") {
		this.name = name;
		this.token = token;
		this.fetcher = fetcher;
		this.api = api;
	}
	async call(method, path, body) {
		let r;
		try {
			r = await this.fetcher(`${this.api}/repos/${this.name.owner}/${this.name.repo}${path}`, {
				method,
				headers: {
					Accept: "application/vnd.github+json",
					Authorization: `Bearer ${this.token}`,
					"X-GitHub-Api-Version": "2022-11-28",
					...body === void 0 ? {} : { "Content-Type": "application/json" }
				},
				...body === void 0 ? {} : { body: JSON.stringify(body) }
			});
		} catch {
			throw new HubError("offline");
		}
		let data = null;
		try {
			data = await r.json();
		} catch {}
		if (r.status === 401) throw new HubError("token", 401);
		if (r.status >= 500) throw new HubError("github", r.status);
		return {
			status: r.status,
			data: isObj(data) ? data : {}
		};
	}
	async need(method, path, body) {
		const r = await this.call(method, path, body);
		if (r.status === 403 || r.status === 404) throw new HubError("repo", r.status);
		if (r.status >= 400) throw new HubError("github", r.status);
		return r.data;
	}
	/** Checks the repo can be reached and is private, and learns its main branch. */
	async open() {
		const info = await this.need("GET", "");
		if (info.private !== true) throw new HubError("public");
		this.branch = s(info.default_branch) || "main";
	}
	/** What is in the repo now. */
	async snapshot() {
		if (!this.branch) await this.open();
		const ref = await this.call("GET", `/git/ref/heads/${this.branch}`);
		if (ref.status === 404 || ref.status === 409) return {
			head: null,
			tree: null,
			files: {},
			device: ""
		};
		if (ref.status >= 400) throw new HubError(ref.status === 403 ? "repo" : "github", ref.status);
		const head = s(ref.data.object?.sha);
		const commit = await this.need("GET", `/git/commits/${head}`);
		const tree = s(commit.tree?.sha);
		const listing = await this.need("GET", `/git/trees/${tree}?recursive=1`);
		if (listing.truncated === true) throw new HubError("github");
		const files = {};
		for (const e of Array.isArray(listing.tree) ? listing.tree : []) if (isObj(e) && e.type === "blob") files[s(e.path)] = s(e.sha);
		return {
			head,
			tree,
			files,
			device: (s(commit.message).match(/^Scriptwright sync from (.+)$/m) ?? [])[1] ?? ""
		};
	}
	/** Whether the repo holds this commit. A repo deleted and made again under the same name does not. */
	async has(commit) {
		const r = await this.call("GET", `/git/commits/${commit}`);
		if (r.status === 403) throw new HubError("repo", 403);
		return r.status < 400;
	}
	async read(sha) {
		const b = await this.need("GET", `/git/blobs/${sha}`);
		return b.encoding === "base64" ? fromBase64(s(b.content)) : s(b.content);
	}
	/**
	* Writes and removes files as one commit on top of `snap`. Answers the new commit's id, or
	* throws HubError('moved') when someone else committed in between (pull and merge again).
	*/
	async commit(snap, write, remove, message) {
		if (snap.head === null || snap.tree === null) {
			const [first, ...rest] = Object.keys(write).sort();
			const r = await this.call("PUT", `/contents/${first}`, {
				message,
				content: toBase64(write[first]),
				branch: this.branch
			});
			if (r.status === 409 || r.status === 422) throw new HubError("moved", r.status);
			if (r.status === 403 || r.status === 404) throw new HubError("repo", r.status);
			if (r.status >= 400) throw new HubError("github", r.status);
			const head = s(r.data.commit?.sha);
			if (!rest.length) return head;
			const now = await this.snapshot();
			return this.commit(now, Object.fromEntries(rest.map((p) => [p, write[p]])), [], message);
		}
		const entries = [...Object.entries(write).map(([path, content]) => ({
			path,
			mode: "100644",
			type: "blob",
			content
		})), ...remove.map((path) => ({
			path,
			mode: "100644",
			type: "blob",
			sha: null
		}))];
		const tree = await this.need("POST", "/git/trees", {
			base_tree: snap.tree,
			tree: entries
		});
		const commit = await this.need("POST", "/git/commits", {
			message,
			tree: s(tree.sha),
			parents: [snap.head]
		});
		const moved = await this.call("PATCH", `/git/refs/heads/${this.branch}`, {
			sha: s(commit.sha),
			force: false
		});
		if (moved.status === 422 || moved.status === 409) throw new HubError("moved", moved.status);
		if (moved.status === 403 || moved.status === 404) throw new HubError("repo", moved.status);
		if (moved.status >= 400) throw new HubError("github", moved.status);
		return s(commit.sha);
	}
};
// src/sync/engine.ts
var MANIFEST = "manifest.json";
var ours = (path) => path === MANIFEST || path === "scratch.json" || /^(scripts|shows|sketches)\/[^/]+\.json$/.test(path);
var text = (v) => `${stable(v)}\n`;
/** The library as files of the sync repo. */
function toFiles(lib) {
	const out = { [MANIFEST]: text({
		app: "scriptwright",
		v: 1,
		deleted: lib.deleted
	}) };
	for (const x of lib.scripts) out[`scripts/${x.id}.json`] = text(x);
	for (const x of lib.shows) out[`shows/${x.id}.json`] = text(x);
	for (const x of lib.sketches) out[`sketches/${x.id}.json`] = text(x);
	out["scratch.json"] = text([...lib.scratch].sort((a, b) => a.id < b.id ? -1 : 1));
	return out;
}
/** Files of the sync repo as a library. A file that cannot be read is left out, never guessed at. */
function fromFiles(files) {
	const raw = {
		scripts: [],
		shows: [],
		sketches: [],
		scratch: [],
		deleted: {}
	};
	for (const [path, body] of Object.entries(files)) {
		let j;
		try {
			j = JSON.parse(body);
		} catch {
			continue;
		}
		if (path === MANIFEST) raw.deleted = j?.deleted ?? {};
		else if (path === "scratch.json") raw.scratch = j;
		else raw[path.split("/")[0]].push(j);
	}
	return tidyLibrary(raw);
}
async function syncOnce(d) {
	await d.hub.open();
	let pulled = 0, keptCount = 0;
	for (let tries = 1;; tries++) {
		const snap = await d.hub.snapshot();
		const remembered = await d.state();
		const state = !!remembered && remembered.repo === d.repo && !!snap.files[MANIFEST] && (remembered.head === snap.head || !!remembered.head && await d.hub.has(remembered.head)) ? remembered : null;
		const baseFiles = state ? toFiles(state.base) : {};
		const remoteFiles = {};
		for (const [path, sha] of Object.entries(snap.files)) {
			if (!ours(path)) continue;
			if (state && state.shas[path] === sha && baseFiles[path] !== void 0) remoteFiles[path] = baseFiles[path];
			else {
				remoteFiles[path] = await d.hub.read(sha);
				pulled++;
				try {
					JSON.parse(remoteFiles[path]);
				} catch {
					throw new HubError("damaged");
				}
			}
		}
		const remote = snap.files[MANIFEST] ? fromFiles(remoteFiles) : emptyLibrary();
		const before = await d.local();
		const { library: merged, kept } = mergeLibrary(state ? state.base : null, before, remote, {
			at: d.now(),
			mine: d.device,
			theirs: snap.device && snap.device !== d.device ? snap.device : "the other device"
		});
		await d.apply(merged, kept, before);
		keptCount += kept.length;
		const want = toFiles(merged);
		const write = {};
		const shas = {};
		for (const [path, body] of Object.entries(want)) {
			shas[path] = await blobSha(body);
			if (snap.files[path] !== shas[path]) write[path] = body;
		}
		const remove = Object.keys(snap.files).filter((p) => ours(p) && !(p in want));
		let head = snap.head ?? "";
		if (Object.keys(write).length || remove.length || !snap.head) try {
			head = await d.hub.commit(snap, write, remove, `Scriptwright sync from ${d.device}`);
		} catch (e) {
			if (e instanceof HubError && e.problem === "moved" && tries < 3) continue;
			throw e;
		}
		await d.setState({
			repo: d.repo,
			head,
			shas,
			base: merged,
			at: d.now()
		});
		return {
			pulled,
			pushed: Object.keys(write).length + remove.length,
			kept: keptCount,
			tries
		};
	}
}
export { Hub, emptyLibrary, fromFiles, isBackup, makeBackup, mergeLibrary, mergeScript, readBackup, syncOnce, tidyScript, toFiles };
