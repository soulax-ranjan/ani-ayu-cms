import { useEffect, useState } from 'react';
import { API_BASE_URL } from './config';

export interface ReelConfig {
    mock: boolean;
    minImages: number;
    maxImages: number;
    /** How many of the first photos get a paid AI motion clip; the rest get a free zoom/pan. */
    aiClips: number;
    aiClipCostUsd: number;
    maxCostUsd: number;
    reelSeconds: number;
    /** Defaults and limits for the "Shop now" end card. */
    endCard: { website: string; label: string; seconds: number; maxWebsiteChars: number; maxLabelChars: number };
    tracks: string[];
}
export interface ReelScene { id: string; label: string; url: string }
export interface ReelJob {
    id: string;
    status: 'running' | 'done' | 'error';
    step: string;
    progress: number;
    log: string[];
    /** Paid AI clips are saved as soon as they are made, so a failed reel can be retried without paying again. */
    outputs: { cutout?: string; enhanced?: string; scenes?: ReelScene[]; aiClips?: ReelScene[]; endCard?: string; reel?: string };
    error: string | null;
    createdAt: number;
    /** Set on a retry: the reel whose saved photos and AI clips it reused. */
    retryOf?: string;
}

export class ApiError extends Error {
    constructor(message: string, public status: number) {
        super(message);
    }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = typeof window !== 'undefined' ? localStorage.getItem('adminToken') : null;
    const res = await fetch(`${API_BASE_URL}${path}`, {
        ...init,
        headers: { ...(init.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    let body: any = null;
    try { body = await res.json(); } catch { /* empty or non-JSON body */ }
    if (!res.ok) throw new ApiError(body?.message || body?.error || `Request failed (${res.status})`, res.status);
    return body as T;
}

export const getReelConfig = () => request<ReelConfig>('/reels/config');
export const createReelJob = (form: FormData) => request<{ id: string }>('/reels/jobs', { method: 'POST', body: form });
/** Makes a reel again from its saved photos and AI clips (no AI cost). `form` holds the logo, music and ending settings, without photos. */
export const retryReelJob = (id: string, form: FormData) =>
    request<{ id: string }>(`/reels/jobs/${encodeURIComponent(id)}/retry`, { method: 'POST', body: form });
export const getReelJob = (id: string) => request<ReelJob>(`/reels/jobs/${encodeURIComponent(id)}`);

/** No progress for this long while running means the job is probably stuck. */
const STALL_MS = 6 * 60 * 1000;
/** A job running longer than this in total is treated as stuck too. */
const MAX_RUN_MS = 20 * 60 * 1000;

/** Polls a job every 2s until it is done or failed. Survives brief network blips. */
export function useReelJob(id: string | null) {
    const [job, setJob] = useState<ReelJob | null>(null);
    const [pollError, setPollError] = useState<ApiError | null>(null);
    const [stalled, setStalled] = useState(false);

    useEffect(() => {
        setJob(null);
        setPollError(null);
        setStalled(false);
        if (!id) return;
        let stopped = false;
        let timer: ReturnType<typeof setTimeout>;
        let misses = 0;
        let lastSignature = '';
        let lastChangeAt = Date.now();

        const tick = async () => {
            try {
                const s = await getReelJob(id);
                if (stopped) return;
                setJob(s);
                setPollError(null);
                misses = 0;
                const signature = `${s.status}|${s.step}|${s.progress}|${s.log.length}`;
                if (signature !== lastSignature) { lastSignature = signature; lastChangeAt = Date.now(); }
                const now = Date.now();
                setStalled(s.status === 'running' && (now - lastChangeAt > STALL_MS || now - s.createdAt > MAX_RUN_MS));
                if (s.status !== 'running') return;
            } catch (e) {
                if (stopped) return;
                const err = e instanceof ApiError ? e : new ApiError(String((e as Error)?.message || e), 0);
                if ([401, 403, 404].includes(err.status)) return setPollError(err);
                if (++misses >= 3) setPollError(new ApiError(`Can't reach the server (${err.message}). Still retrying…`, 0));
            }
            timer = setTimeout(tick, 2000);
        };
        tick();
        return () => { stopped = true; clearTimeout(timer); };
    }, [id]);

    return { job, pollError, stalled };
}

/** Reels started in this browser, newest first. The API has no list endpoint yet. */
export interface RecentReel { id: string; startedAt: number }
const RECENT_KEY = 'reelRecentJobs';
const LEGACY_LAST_JOB_KEY = 'reelLastJob';
const MAX_RECENT = 10;

export function getRecentReels(): RecentReel[] {
    if (typeof window === 'undefined') return [];
    let list: RecentReel[] = [];
    try { list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { /* corrupt entry */ }
    if (!Array.isArray(list)) list = [];
    // Carry over the single job remembered by the earlier version of this page.
    const legacy = localStorage.getItem(LEGACY_LAST_JOB_KEY);
    if (legacy && !list.some((r) => r.id === legacy)) list.unshift({ id: legacy, startedAt: Date.now() });
    return list.filter((r) => r && typeof r.id === 'string').slice(0, MAX_RECENT);
}

function saveRecentReels(list: RecentReel[]) {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
}

export function addRecentReel(id: string, startedAt = Date.now()) {
    const list = getRecentReels().filter((r) => r.id !== id);
    saveRecentReels([{ id, startedAt }, ...list]);
}

export function removeRecentReel(id: string) {
    saveRecentReels(getRecentReels().filter((r) => r.id !== id));
    if (localStorage.getItem(LEGACY_LAST_JOB_KEY) === id) localStorage.removeItem(LEGACY_LAST_JOB_KEY);
}

/** Object URL for a local File, revoked when the file changes or the component unmounts. */
export function useObjectUrl(file: File | null) {
    const [url, setUrl] = useState<string | null>(null);
    useEffect(() => {
        if (!file) { setUrl(null); return; }
        const u = URL.createObjectURL(file);
        setUrl(u);
        return () => URL.revokeObjectURL(u);
    }, [file]);
    return url;
}
