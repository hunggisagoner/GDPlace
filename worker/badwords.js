// Words that may not appear in a Group ID name (the names are shown to every player).

// Vietnamese with its marks: matched as whole words only, because without marks many are innocent ("các", "lớn", "du")
const MARKED = ["địt", "đụ", "đéo", "đếch", "lồn", "cặc", "buồi", "đĩ", "điếm", "cức", "đụ má", "đụ mẹ", "chó đẻ", "óc chó", "mẹ mày", "má mày", "cha mày", "bố mày"];
// harmless-looking without marks, or slang: whole words
const WORDS = ["dm", "dmm", "dcm", "dkm", "vcl", "vkl", "vl", "cc", "clgt", "cmm", "ditme", "cailon", "concac", "dit me", "du ma", "con cac", "cai lon", "cho de", "oc cho",
	"ass", "asshole", "dick", "cock", "pussy", "sex", "cum", "slut", "whore", "rape", "fag", "faggot", "retard", "nazi", "hitler", "kkk", "penis", "vagina"];
// strong enough to be refused even inside a longer word
const ANYWHERE = ["fuck", "shit", "bitch", "nigger", "nigga", "cunt", "porn", "dickhead", "motherf", "ditme", "vailon"];

const LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s", "!": "i" };

const words = (text) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
// single letters spelled out ("f u c k", "d.m") are glued back into one word
const glue = (list) => {
	const out = [];
	let spelled = "";
	for (const w of [...list, ""]) {
		if (w.length === 1) spelled += w;
		else {
			if (spelled) out.push(spelled);
			spelled = "";
			if (w) out.push(w);
		}
	}
	return out;
};
const has = (list, banned) => {
	const line = ` ${list.join(" ")} `;
	return banned.some((b) => line.includes(` ${b} `));
};

export function isBadName(name) {
	const lower = name.normalize("NFC").toLowerCase().replace(/[\u200b-\u200f\u2060\ufeff]/g, "");
	if (has(glue(words(lower)), MARKED)) return true;
	// only words that have a letter are read as leetspeak, so "Part 1" stays "part 1"
	const plain = lower
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.replace(/đ/g, "d")
		.split(/\s+/)
		.map((w) => (/[a-z]/.test(w) ? w.replace(/[013457@$!](?=.*[a-z])|(?<=[a-z].*)[013457@$]/g, (c) => LEET[c]) : w))
		.join(" ");
	// Vietnamese words that still carry marks were judged above: skip them here
	const marked = new Set(words(lower).filter((w) => /[^\x00-\x7f]/.test(w)).map((w) => w.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d")));
	const list = glue(words(plain));
	const unmarked = list.filter((w) => !marked.has(w));
	const squeezed = unmarked.map((w) => w.replace(/(.)\1{2,}/g, "$1"));
	return has(unmarked, WORDS) || has(squeezed, WORDS) || squeezed.some((w) => ANYWHERE.some((b) => w.includes(b) || w.replace(/(.)\1+/g, "$1") === b));
}
