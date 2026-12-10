'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
    ApiError, addRecentReel, createReelJob, getRecentReels, getReelConfig, removeRecentReel, useObjectUrl, useReelJob,
    type RecentReel, type ReelConfig,
} from '../../lib/reelsApi';
import { GarmentDrop, FilePick, checkImage } from './FileFields';
import ReelPreview, { type LogoPosition } from './ReelPreview';
import RecentReels from './RecentReels';

const LAST_JOB_KEY = 'reelLastJob';
const MAX_SHOTS = 5;
const LOGO_POSITIONS: { id: LogoPosition; label: string }[] = [
    { id: 'top-right', label: 'Top right' },
    { id: 'top-left', label: 'Top left' },
    { id: 'bottom-left', label: 'Bottom left' },
    { id: 'center', label: 'Centre' },
];

const label = 'text-xs font-black text-gray-400 uppercase tracking-widest ml-1';

function Chip({ on, disabled, onClick, children }: { on: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            disabled={disabled}
            onClick={onClick}
            aria-pressed={on}
            className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold border transition-all disabled:opacity-50 disabled:cursor-not-allowed
                ${on ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'}`}
        >
            {children}
        </button>
    );
}

export default function ReelStudio() {
    const router = useRouter();
    const [config, setConfig] = useState<ReelConfig | null>(null);
    const [configError, setConfigError] = useState<ApiError | null>(null);

    const [garment, setGarment] = useState<File | null>(null);
    const [removeBg, setRemoveBg] = useState(true);
    const [shots, setShots] = useState<string[]>([]);
    const [style, setStyle] = useState('minimal');
    const [logo, setLogo] = useState<File | null>(null);
    const [logoPosition, setLogoPosition] = useState<LogoPosition>('top-right');
    const [logoScale, setLogoScale] = useState(0.2);
    const [music, setMusic] = useState<File | null>(null);
    const [track, setTrack] = useState('');

    const [jobId, setJobId] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);
    const { job, pollError, stalled } = useReelJob(jobId);
    const [recent, setRecent] = useState<RecentReel[]>([]);
    const refreshRecent = () => setRecent(getRecentReels());

    const garmentUrl = useObjectUrl(garment);
    const logoUrl = useObjectUrl(logo);
    const busy = submitting || job?.status === 'running';
    const sessionExpired = [configError, pollError].some((e) => e?.status === 401 || e?.status === 403);

    useEffect(() => {
        getReelConfig()
            .then((c) => {
                setConfig(c);
                setShots(c.shots.filter((s) => s.default).map((s) => s.id));
                if (c.styles[0] && !c.styles.some((s) => s.id === 'minimal')) setStyle(c.styles[0].id);
            })
            .catch((e) => setConfigError(e instanceof ApiError ? e : new ApiError(String(e?.message || e), 0)));

        // Resume a job from ?job=<id>, or the last one started in this browser.
        const fromUrl = new URLSearchParams(window.location.search).get('job');
        const resumed = fromUrl || localStorage.getItem(LAST_JOB_KEY);
        if (resumed) {
            setJobId(resumed);
            if (!getRecentReels().some((r) => r.id === resumed)) addRecentReel(resumed);
        }
        refreshRecent();
    }, []);

    // A missing job (e.g. a stale link) should not block the page.
    useEffect(() => {
        if (pollError?.status === 404) {
            if (jobId) removeRecentReel(jobId);
            localStorage.removeItem(LAST_JOB_KEY);
            setJobId(null);
            refreshRecent();
            router.replace('/admin/reels');
        }
    }, [pollError, router, jobId]);

    const openReel = (id: string) => {
        localStorage.setItem(LAST_JOB_KEY, id);
        setJobId(id);
        router.replace(`/admin/reels?job=${id}`);
    };

    const toggleShot = (id: string) =>
        setShots((cur) => (cur.includes(id) ? cur.filter((s) => s !== id) : cur.length < MAX_SHOTS ? [...cur, id] : cur));

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setFormError(null);
        if (!garment) return setFormError('Add a product photo first.');
        if (shots.length < 2) return setFormError('Pick at least 2 shots.');

        const fd = new FormData();
        fd.append('shots', JSON.stringify(shots));
        fd.append('style', style);
        fd.append('removeBg', String(removeBg));
        fd.append('logoPosition', logoPosition);
        fd.append('logoScale', String(logoScale));
        if (!music && track) fd.append('track', track);
        fd.append('garment', garment);
        if (logo) fd.append('logo', logo);
        if (music) fd.append('music', music);

        setSubmitting(true);
        try {
            const { id } = await createReelJob(fd);
            localStorage.setItem(LAST_JOB_KEY, id);
            addRecentReel(id);
            refreshRecent();
            setJobId(id);
            router.replace(`/admin/reels?job=${id}`);
        } catch (err) {
            const apiErr = err instanceof ApiError ? err : null;
            if (apiErr && (apiErr.status === 401 || apiErr.status === 403)) setConfigError(apiErr);
            setFormError(apiErr?.message || 'Could not start the reel. Check your connection and try again.');
        } finally {
            setSubmitting(false);
        }
    };

    const reset = () => {
        localStorage.removeItem(LAST_JOB_KEY);
        setJobId(null);
        router.replace('/admin/reels');
    };

    if (sessionExpired) {
        return (
            <div className="md-card p-8 text-center max-w-md mx-auto">
                <p className="font-semibold text-gray-900 mb-2">Your admin session has expired.</p>
                <p className="text-sm text-gray-500 mb-5">Log in again to keep making reels.</p>
                <button
                    type="button"
                    className="md-btn-primary"
                    onClick={() => { localStorage.removeItem('adminToken'); router.push('/login'); }}
                >
                    Log in again
                </button>
            </div>
        );
    }

    return (
        <div className="space-y-8">
            <header className="flex flex-wrap justify-between items-start gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Reels</h1>
                    <p className="text-sm text-gray-500 mt-1">
                        Turn one product photo into a 9-second Instagram reel with hanging and tabletop shots.
                    </p>
                </div>
                {config && (
                    <span className={`px-3 py-1 rounded-full text-xs font-bold ${config.mock ? 'bg-yellow-100 text-yellow-800' : 'bg-green-100 text-green-800'}`}>
                        {config.mock ? 'Test mode: no AI, no cost' : 'AI mode: about $1.70 per reel'}
                    </span>
                )}
            </header>

            {configError && !sessionExpired && (
                <div className="p-3 bg-red-50 border border-red-100 text-red-700 rounded-xl text-sm">
                    Could not load reel settings: {configError.message}
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
                <form onSubmit={submit} className="lg:col-span-2 space-y-6">
                    <fieldset disabled={busy} className="space-y-6">
                        <section className="md-card p-5 space-y-4">
                            <h2 className="text-lg font-black text-gray-900">1. Product photo</h2>
                            <GarmentDrop file={garment} disabled={busy} onFile={(f) => { setGarment(f); setFormError(null); }} onError={setFormError} />
                            <label className="flex items-center gap-2 text-sm text-gray-700">
                                <input type="checkbox" checked={removeBg} onChange={(e) => setRemoveBg(e.target.checked)} className="w-4 h-4" />
                                Remove the background automatically
                            </label>
                        </section>

                        <section className="md-card p-5 space-y-5">
                            <div>
                                <h2 className="text-lg font-black text-gray-900">2. Shots</h2>
                                <p className="text-xs text-gray-500 mt-1">Pick 2–{MAX_SHOTS}. They play in the order you pick them.</p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {config?.shots.map((s) => {
                                    const n = shots.indexOf(s.id);
                                    return (
                                        <Chip key={s.id} on={n >= 0} disabled={busy || (n < 0 && shots.length >= MAX_SHOTS)} onClick={() => toggleShot(s.id)}>
                                            {n >= 0 && <span className="w-5 h-5 rounded-full bg-white text-gray-900 text-xs flex items-center justify-center">{n + 1}</span>}
                                            {s.label}
                                        </Chip>
                                    );
                                }) ?? <span className="text-sm text-gray-400">Loading…</span>}
                            </div>
                            <div className="space-y-2">
                                <span className={label}>Look</span>
                                <div className="flex flex-wrap gap-2">
                                    {config?.styles.map((s) => (
                                        <Chip key={s.id} on={style === s.id} disabled={busy} onClick={() => setStyle(s.id)}>{s.label}</Chip>
                                    ))}
                                </div>
                            </div>
                        </section>

                        <section className="md-card p-5 space-y-5">
                            <h2 className="text-lg font-black text-gray-900">3. Logo and music</h2>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                                <div className="space-y-2">
                                    <span className={label}>Logo</span>
                                    <FilePick label="Upload logo" accept="image/png,image/jpeg,image/webp" file={logo} disabled={busy} onChange={setLogo} onError={setFormError} validate={checkImage} />
                                    <p className="text-xs text-gray-400 ml-1">A PNG with a transparent background looks best.</p>
                                </div>
                                <div className="space-y-2">
                                    <span className={label}>Logo position</span>
                                    <select value={logoPosition} onChange={(e) => setLogoPosition(e.target.value as LogoPosition)} className="md-input">
                                        {LOGO_POSITIONS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                                    </select>
                                </div>
                                <div className="space-y-2 sm:col-span-2">
                                    <span className={label}>Logo size: {Math.round(logoScale * 100)}% of the width</span>
                                    <input type="range" min={0.08} max={0.4} step={0.01} value={logoScale} onChange={(e) => setLogoScale(Number(e.target.value))} className="w-full" />
                                </div>
                                <div className="space-y-2">
                                    <span className={label}>Music file</span>
                                    <FilePick
                                        label="Upload music"
                                        accept="audio/*,.mp3,.m4a,.wav"
                                        file={music}
                                        disabled={busy}
                                        onChange={setMusic}
                                        onError={setFormError}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <span className={label}>Or a track from the library</span>
                                    <select value={track} onChange={(e) => setTrack(e.target.value)} disabled={busy || !!music} className="md-input">
                                        <option value="">No music</option>
                                        {config?.tracks.map((t) => <option key={t} value={t}>{t.replace(/\.[^.]+$/, '')}</option>)}
                                    </select>
                                </div>
                            </div>
                            <p className="text-xs text-gray-400">
                                Use music you have a licence for. Instagram may mute commercial songs.
                            </p>
                        </section>
                    </fieldset>

                    {formError && (
                        <div className="p-3 bg-red-50 border border-red-100 text-red-700 rounded-xl text-sm font-semibold">{formError}</div>
                    )}
                    {pollError && pollError.status === 0 && (
                        <div className="p-3 bg-yellow-50 border border-yellow-100 text-yellow-800 rounded-xl text-sm">{pollError.message}</div>
                    )}

                    <button
                        type="submit"
                        disabled={busy || !config}
                        className="w-full py-4 bg-gray-900 text-white font-bold rounded-2xl hover:bg-gray-800 transition-all shadow-sm active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {submitting ? 'Uploading…' : job?.status === 'running' ? `${job.step}…` : 'Create reel'}
                    </button>
                </form>

                <aside className="lg:sticky lg:top-8 space-y-4">
                    <ReelPreview job={job} stalled={stalled} garmentUrl={garmentUrl} logoUrl={logoUrl} logoPosition={logoPosition} logoScale={logoScale} onReset={reset} />
                    <RecentReels reels={recent} activeId={jobId} activeJob={job} onOpen={openReel} onChange={refreshRecent} />
                </aside>
            </div>
        </div>
    );
}
