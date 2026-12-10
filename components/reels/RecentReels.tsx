'use client';

import { useEffect, useState } from 'react';
import { ApiError, getReelJob, removeRecentReel, type RecentReel, type ReelJob } from '../../lib/reelsApi';

type Entry = RecentReel & { job?: ReelJob; failed?: boolean };

const BADGE: Record<ReelJob['status'], { text: string; cls: string }> = {
    running: { text: 'In progress', cls: 'bg-indigo-50 text-indigo-700' },
    done: { text: 'Ready', cls: 'bg-green-50 text-green-700' },
    error: { text: 'Failed', cls: 'bg-red-50 text-red-700' },
};

function when(ms: number) {
    return new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

interface RecentReelsProps {
    reels: RecentReel[];
    activeId: string | null;
    /** The live, polled state of the open reel, so its row stays current. */
    activeJob: ReelJob | null;
    onOpen: (id: string) => void;
    onChange: () => void;
}

/** Reels started in this browser, with their current status from the API. */
export default function RecentReels({ reels, activeId, activeJob, onOpen, onChange }: RecentReelsProps) {
    const [entries, setEntries] = useState<Entry[]>(reels);

    useEffect(() => {
        let cancelled = false;
        setEntries(reels);
        Promise.allSettled(reels.map((r) => getReelJob(r.id))).then((results) => {
            if (cancelled) return;
            const gone: string[] = [];
            const next = reels.map((r, i) => {
                const res = results[i];
                if (res.status === 'fulfilled') return { ...r, job: res.value };
                if (res.reason instanceof ApiError && res.reason.status === 404) gone.push(r.id);
                return { ...r, failed: true };
            });
            if (gone.length) {
                // The API no longer has these jobs; drop them from the list.
                gone.forEach(removeRecentReel);
                onChange();
                return;
            }
            setEntries(next);
        });
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reels]);

    if (entries.length === 0) return null;

    return (
        <div className="md-card p-4">
            <h3 className="text-xs font-black text-gray-400 uppercase tracking-widest mb-3">Recent reels</h3>
            <ul className="divide-y divide-gray-100">
                {entries.map((entry) => {
                    const e = activeJob && entry.id === activeJob.id ? { ...entry, job: activeJob, failed: false } : entry;
                    const badge = e.job ? BADGE[e.job.status] : null;
                    const active = e.id === activeId;
                    return (
                        <li key={e.id} className="flex items-center gap-2 py-2">
                            <button
                                type="button"
                                onClick={() => onOpen(e.id)}
                                disabled={active}
                                className={`flex-1 min-w-0 text-left text-sm rounded-lg px-2 py-1 transition-colors ${active ? 'bg-gray-50 cursor-default' : 'hover:bg-gray-50'}`}
                            >
                                <span className="block font-semibold text-gray-800 truncate">
                                    {when(e.job?.createdAt ?? e.startedAt)}
                                    {active && <span className="ml-2 text-xs font-normal text-gray-400">(open)</span>}
                                </span>
                                <span className="block text-xs text-gray-400 truncate">
                                    {e.job?.status === 'running' ? `${e.job.step} · ${e.job.progress}%` : e.job?.status === 'error' ? e.job.error : `#${e.id.slice(0, 8)}`}
                                </span>
                            </button>
                            {badge ? (
                                <span className={`shrink-0 px-2 py-0.5 rounded-full text-xs font-bold ${badge.cls}`}>{badge.text}</span>
                            ) : (
                                <span className="shrink-0 text-xs text-gray-400">{e.failed ? 'Unavailable' : '…'}</span>
                            )}
                            <button
                                type="button"
                                aria-label="Remove from list"
                                title="Remove from list"
                                onClick={() => { removeRecentReel(e.id); onChange(); }}
                                className="shrink-0 w-6 h-6 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100"
                            >
                                ×
                            </button>
                        </li>
                    );
                })}
            </ul>
            <p className="text-xs text-gray-400 mt-2">Only reels started in this browser are listed.</p>
        </div>
    );
}
