'use client';

import { useRef, useState } from 'react';
import { useObjectUrl } from '../../lib/reelsApi';

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // matches the API's multipart limit
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export function checkImage(file: File): string | null {
    if (!IMAGE_TYPES.includes(file.type)) return 'Use a JPG, PNG or WebP image.';
    if (file.size > MAX_UPLOAD_BYTES) return 'That image is larger than 50 MB.';
    return null;
}

// Stable React key per File object, even when the same photo is added twice.
const fileIds = new WeakMap<File, number>();
let nextFileId = 0;
const fileKey = (f: File) => {
    if (!fileIds.has(f)) fileIds.set(f, ++nextFileId);
    return fileIds.get(f)!;
};

function PhotoThumb({ file, index, ai, count, disabled, onMove, onRemove }: {
    file: File; index: number; ai: boolean; count: number; disabled?: boolean;
    onMove: (from: number, to: number) => void; onRemove: (index: number) => void;
}) {
    const url = useObjectUrl(file);
    const btn = 'w-7 h-7 rounded-full bg-white shadow text-gray-700 text-sm hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed';
    return (
        <li className="relative rounded-xl overflow-hidden bg-gray-100 border border-gray-200" style={{ aspectRatio: '9 / 16' }}>
            {url && <img src={url} alt={`Photo ${index + 1}`} className="w-full h-full object-cover" />}
            <span className="absolute top-2 left-2 w-6 h-6 rounded-full bg-gray-900 text-white text-xs font-bold flex items-center justify-center">{index + 1}</span>
            {ai && (
                <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-indigo-600 text-white font-bold" style={{ fontSize: 10, lineHeight: '14px' }} title="Animated with AI">
                    AI
                </span>
            )}
            <div className="absolute bottom-2 left-0 right-0 flex justify-center gap-1">
                <button type="button" className={btn} disabled={disabled || index === 0} onClick={() => onMove(index, index - 1)} aria-label={`Move photo ${index + 1} earlier`}>←</button>
                <button type="button" className={`${btn} hover:text-red-600`} disabled={disabled} onClick={() => onRemove(index)} aria-label={`Remove photo ${index + 1}`}>×</button>
                <button type="button" className={btn} disabled={disabled || index === count - 1} onClick={() => onMove(index, index + 1)} aria-label={`Move photo ${index + 1} later`}>→</button>
            </div>
        </li>
    );
}

interface PhotoPickerProps {
    files: File[];
    max: number;
    /** How many of the first photos get AI motion (the rest get a free zoom/pan). */
    aiCount: number;
    disabled?: boolean;
    onChange: (files: File[]) => void;
    onError: (message: string) => void;
}

/** Choose, drop, reorder and remove the photos that become the reel's clips, in play order. */
export function PhotoPicker({ files, max, aiCount, disabled, onChange, onError }: PhotoPickerProps) {
    const [over, setOver] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const full = files.length >= max;

    const add = (list?: FileList | null) => {
        if (!list?.length) return;
        const picked = Array.from(list);
        const bad = picked.map(checkImage).find(Boolean);
        const ok = picked.filter((f) => !checkImage(f));
        const room = max - files.length;
        if (bad) onError(bad);
        else if (ok.length > room) onError(`A reel takes up to ${max} photos, so only the first ${room} were added.`);
        if (ok.length && room > 0) onChange([...files, ...ok.slice(0, room)]);
    };
    const move = (from: number, to: number) => {
        const next = [...files];
        const [f] = next.splice(from, 1);
        next.splice(to, 0, f);
        onChange(next);
    };
    const remove = (i: number) => onChange(files.filter((_, n) => n !== i));

    return (
        <div
            onDragOver={(e) => { e.preventDefault(); if (!disabled && !full) setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); if (!disabled && !full) add(e.dataTransfer.files); }}
            className={`rounded-2xl border-2 border-dashed p-3 transition-all ${over ? 'border-indigo-500 bg-indigo-50' : 'border-gray-200 bg-gray-50'}`}
        >
            <input
                ref={inputRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={disabled}
                onChange={(e) => { add(e.target.files); e.target.value = ''; }}
            />
            <ul className="grid grid-cols-3 sm:grid-cols-5 gap-3">
                {files.map((f, i) => (
                    <PhotoThumb key={fileKey(f)} file={f} index={i} ai={i < aiCount} count={files.length} disabled={disabled} onMove={move} onRemove={remove} />
                ))}
                {!full && (
                    <li style={{ aspectRatio: '9 / 16' }}>
                        <button
                            type="button"
                            disabled={disabled}
                            onClick={() => inputRef.current?.click()}
                            className="w-full h-full rounded-xl border-2 border-dashed border-gray-300 bg-white text-gray-500 hover:border-indigo-400 hover:text-indigo-600 flex flex-col items-center justify-center gap-1 p-2 text-center disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <span className="text-2xl leading-none">+</span>
                            <span className="text-xs font-semibold">{files.length ? 'Add photo' : 'Add photos'}</span>
                        </button>
                    </li>
                )}
            </ul>
            {files.length === 0 && (
                <p className="text-xs text-gray-500 mt-3 text-center">Drop photos here, or click Add photos. You can pick several at once.</p>
            )}
        </div>
    );
}

interface FilePickProps {
    label: string;
    accept: string;
    file: File | null;
    disabled?: boolean;
    onChange: (file: File | null) => void;
    onError: (message: string) => void;
    validate?: (file: File) => string | null;
}

/** Compact "choose file / remove" control for the logo and music uploads. */
export function FilePick({ label, accept, file, disabled, onChange, onError, validate }: FilePickProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    return (
        <div className="flex items-center gap-2 min-w-0">
            <input
                ref={inputRef}
                type="file"
                accept={accept}
                className="hidden"
                disabled={disabled}
                onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    const problem = validate?.(f) ?? (f.size > MAX_UPLOAD_BYTES ? 'That file is larger than 50 MB.' : null);
                    if (problem) onError(problem);
                    else onChange(f);
                }}
            />
            <button
                type="button"
                disabled={disabled}
                onClick={() => inputRef.current?.click()}
                className="shrink-0 px-4 py-2 bg-indigo-50 text-indigo-700 text-xs font-bold uppercase tracking-wider rounded-xl hover:bg-indigo-100 transition-all disabled:opacity-50"
            >
                {file ? 'Change' : label}
            </button>
            {file && (
                <>
                    <span className="text-sm text-gray-700 truncate" title={file.name}>{file.name}</span>
                    <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onChange(null)}
                        className="shrink-0 w-7 h-7 rounded-full text-gray-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-50"
                        aria-label={`Remove ${file.name}`}
                    >
                        ×
                    </button>
                </>
            )}
        </div>
    );
}
