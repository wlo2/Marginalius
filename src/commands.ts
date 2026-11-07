import { Editor, Notice } from "obsidian";
import type MarginaliusPlugin from "./main";
import { findMarginalia } from "./parser";

/**
 * Turn each selection into a marginalia note, or insert an empty one at each
 * cursor: `%%> selection %%` (left) or `%%< selection %%` (right).
 */
export function insertMarginalia(editor: Editor, side: "left" | "right"): void {
	const marker = side === "left" ? ">" : "<";
	const doc = editor.getValue();
	// One edit per selection, so multi-cursor keeps each selection's own text.
	const edits = editor
		.listSelections()
		.map(({ anchor, head }) => {
			const a = editor.posToOffset(anchor);
			const h = editor.posToOffset(head);
			const from = Math.min(a, h);
			const to = Math.max(a, h);
			const text = doc.slice(from, to);
			return { from, to, text, note: `%%${marker} ${text} %%` };
		})
		.sort((x, y) => x.from - y.from);

	// Wrapping an existing note or comment, or inserting inside one, would
	// nest the markers and break both. Inline code is matched so that a `%%`
	// in it does not pair up with a real one.
	const comments = [...doc.matchAll(/`[^`\n]*`|%%[\s\S]*?%%/g)]
		.filter((m) => m[0].startsWith("%%"))
		.map((m) => ({ from: m.index, to: m.index + m[0].length }));
	const taken = [...findMarginalia(doc), ...comments];
	const nested = edits.some(
		(edit) => edit.text.includes("%%") || taken.some((span) => span.from < edit.to && edit.from < span.to)
	);
	if (nested) {
		new Notice("A marginalia note can't go inside another note or comment");
		return;
	}

	editor.transaction({
		changes: edits.map((edit) => ({
			from: editor.offsetToPos(edit.from),
			to: editor.offsetToPos(edit.to),
			text: edit.note,
		})),
	});

	// Cursor inside each empty note (after "%%> "), or after each wrapped one.
	let shift = 0;
	editor.setSelections(
		edits.map((edit) => {
			const start = edit.from + shift;
			shift += edit.note.length - edit.text.length;
			const at = edit.text ? start + edit.note.length : start + 4;
			return { anchor: editor.offsetToPos(at) };
		})
	);
}

export function registerCommands(plugin: MarginaliusPlugin): void {
	plugin.addCommand({
		id: "insert-marginalia-left",
		name: "Insert left marginalia (%%> … %%)",
		editorCallback: (editor) => insertMarginalia(editor, "left"),
	});

	plugin.addCommand({
		id: "insert-marginalia-right",
		name: "Insert right marginalia (%%< … %%)",
		editorCallback: (editor) => insertMarginalia(editor, "right"),
	});
}
