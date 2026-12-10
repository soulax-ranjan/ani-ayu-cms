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

interface GarmentDropProps {
    file: File | null;
    disabled?: boolean;
    onFile: (file: File) => void;
    onError: (message: string) => void;
}

/** Large drag-and-drop area for the product photo, with a preview once chosen. */
export function GarmentDrop({ file, disabled, onFile, onError }: GarmentDropProps) {
    const [over, setOver] = useState(false);
    const preview = useObjectUrl(file);
    const inputRef = useRef<HTMLInputElement>(null);

    const take = (f?: File | null) => {
        if (!f) return;
        const problem = checkImage(f);
        if (problem) onError(problem);
        else onFile(f);
    };

    return (
        <div
            role="button"
            tabIndex={0}
            aria-disabled={disabled}
            onClick={() => !disabled && inputRef.current?.click()}
            onKeyDown={(e) => { if (!disabled && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); inputRef.current?.click(); } }}
            onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); if (!disabled) take(e.dataTransfer.files?.[0]); }}
            className={`relative flex items-center justify-center rounded-2xl border-2 border-dashed transition-all text-center overflow-hidden
                ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}
                ${over ? 'border-indigo-500 bg-indigo-50' : 'border-gray-200 bg-gray-50 hover:border-indigo-300'}`}
            style={{ minHeight: 240 }}
        >
            <input
                ref={inputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={disabled}
                onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }}
            />
            {preview ? (
                <>
                    <img src={preview} alt="Selected product" className="object-contain" style={{ maxHeight: 320, maxWidth: '100%' }} />
                    {!disabled && (
                        <span className="absolute bottom-3 right-3 px-3 py-1 rounded-full bg-white shadow text-xs font-semibold text-gray-700">
                            Replace photo
                        </span>
                    )}
                </>
            ) : (
                <div className="p-6 text-gray-500">
                    <svg className="w-10 h-10 mx-auto mb-3 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 16l4.6-4.6a2 2 0 012.8 0L16 16m-2-2l1.6-1.6a2 2 0 012.8 0L20 14M14 8h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    <p className="font-semibold text-gray-800">Drop a product photo here, or click to choose one</p>
                    <p className="text-xs mt-1">JPG, PNG or WebP, up to 50 MB. One garment, clearly visible.</p>
                </div>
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
