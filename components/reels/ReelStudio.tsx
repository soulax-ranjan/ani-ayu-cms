'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
    ApiError, addRecentReel, createReelJob, getRecentReels, getReelConfig, removeRecentReel, retryReelJob, useObjectUrl, useReelJob,
    type RecentReel, type ReelConfig,
} from '../../lib/reelsApi';
import { PhotoPicker, FilePick, checkImage } from './FileFields';
import ReelPreview, { type LogoPosition } from './ReelPreview';
import RecentReels from './RecentReels';

const LAST_JOB_KEY = 'reelLastJob';
const LOGO_POSITIONS: { id: LogoPosition; label: string }[] = [
    { id: 'top-right', label: 'Top right' },
    { id: 'top-left', label: 'Top left' },
    { id: 'bottom-left', label: 'Bottom left' },
    { id: 'center', label: 'Centre' },
];

const label = 'text-xs font-black text-gray-400 uppercase tracking-widest ml-1';
const usd = (n: number) => `$${n.toFixed(2)}`;

/** Small look-alike of the API's end card (ani-ayu-api src/lib/reels/endcard.js), drawn in 1080x1920 units. */
function EndCardPreview({ backgroundUrl, logoUrl, website, label }: { backgroundUrl: string | null; logoUrl: string | null; website: string; label: string }) {
    const ivory = '#f8f2ea';
    const serif = "'Cormorant Garamond', Georgia, serif";
    const ctaY = logoUrl ? 1330 : 1205;
    return (
        <div className="shrink-0 mx-auto rounded-lg overflow-hidden relative shadow-sm" style={{ width: 150, aspectRatio: '9 / 16', background: '#140e0a' }} aria-label="Ending preview">
            {/* The reel's last frame under a deep, warm fade (as the API draws it). */}
            {backgroundUrl && <img src={backgroundUrl} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover" style={{ filter: 'blur(1px)', transform: 'scale(1.03)' }} />}
            <div className="absolute inset-0" style={{ background: 'linear-gradient(rgba(20,14,10,0.15), rgba(20,14,10,0.55) 35%, rgba(20,14,10,0.72) 75%, rgba(20,14,10,0.85))' }} />
            <svg viewBox="0 0 1080 1920" className="absolute inset-0 w-full h-full" aria-hidden>
                {logoUrl ? (
                    <>
                        <image href={logoUrl} x="220" y="730" width="640" height="230" preserveAspectRatio="xMidYMax meet" style={{ filter: 'brightness(0) invert(0.96)' }} />
                        <text x="540" y="1205" textAnchor="middle" fill={ivory} fontSize="78" fontStyle="italic" fontFamily={serif}>{website}</text>
                    </>
                ) : (
                    <text x="540" y="930" textAnchor="middle" fill={ivory} fontSize="104" fontStyle="italic" fontFamily={serif}>{website}</text>
                )}
                <line x1="470" y1="1085" x2="610" y2="1085" stroke="#c9a46a" strokeWidth="3" />
                <text x="540" y={ctaY} textAnchor="middle" fill={ivory} fontSize="28" fontWeight="600" letterSpacing="12" fontFamily="Poppins, system-ui, sans-serif">{label.toUpperCase()}</text>
                <line x1="430" y1={ctaY + 26} x2="650" y2={ctaY + 26} stroke={ivory} strokeWidth="2" opacity="0.8" />
            </svg>
        </div>
    );
}

export default function ReelStudio() {
    const router = useRouter();
    const [config, setConfig] = useState<ReelConfig | null>(null);
    const [configError, setConfigError] = useState<ApiError | null>(null);

    const [photos, setPhotos] = useState<File[]>([]);
    const [endCard, setEndCard] = useState(true);
    const [endWebsite, setEndWebsite] = useState('');
    const [endLabel, setEndLabel] = useState('');
    const [logo, setLogo] = useState<File | null>(null);
    const [logoPosition, setLogoPosition] = useState<LogoPosition>('top-right');
    const [logoScale, setLogoScale] = useState(0.2);
    const [music, setMusic] = useState<File | null>(null);
    const [track, setTrack] = useState('');

    const [jobId, setJobId] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);
    const [retryError, setRetryError] = useState<string | null>(null);
    const { job, pollError, stalled } = useReelJob(jobId);
    const [recent, setRecent] = useState<RecentReel[]>([]);
    const refreshRecent = () => setRecent(getRecentReels());

    const firstPhotoUrl = useObjectUrl(photos[0] ?? null);
    const lastPhotoUrl = useObjectUrl(photos.length ? photos[photos.length - 1] : null);
    // Paid AI clips actually used: no more than the photos chosen (or the full allowance before any are).
    const estimatedCost = config ? Math.min(config.aiClips, photos.length || config.aiClips) * config.aiClipCostUsd : 0;
    const logoUrl = useObjectUrl(logo);
    const busy = submitting || job?.status === 'running';
    const sessionExpired = [configError, pollError].some((e) => e?.status === 401 || e?.status === 403);

    useEffect(() => {
        getReelConfig()
            .then((c) => {
                setConfig(c);
                if (c.endCard) {
                    setEndWebsite(c.endCard.website);
                    setEndLabel(c.endCard.label);
                }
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

    useEffect(() => setRetryError(null), [jobId]);

    const openReel = (id: string) => {
        localStorage.setItem(LAST_JOB_KEY, id);
        setJobId(id);
        router.replace(`/admin/reels?job=${id}`);
    };

    /** The logo, music and ending settings from the form; used by a new reel and by a retry. */
    const settingsForm = () => {
        const fd = new FormData();
        fd.append('logoPosition', logoPosition);
        fd.append('endCard', String(endCard));
        if (endCard) {
            fd.append('endCardWebsite', endWebsite.trim());
            fd.append('endCardLabel', endLabel.trim());
        }
        fd.append('logoScale', String(logoScale));
        if (!music && track) fd.append('track', track);
        if (logo) fd.append('logo', logo);
        if (music) fd.append('music', music);
        return fd;
    };

    /** Starts a job and opens it; errors go to `onError`. */
    const start = async (send: () => Promise<{ id: string }>, onError: (message: string) => void) => {
        setSubmitting(true);
        try {
            const { id } = await send();
            localStorage.setItem(LAST_JOB_KEY, id);
            addRecentReel(id);
            refreshRecent();
            setJobId(id);
            router.replace(`/admin/reels?job=${id}`);
        } catch (err) {
            const apiErr = err instanceof ApiError ? err : null;
            if (apiErr && (apiErr.status === 401 || apiErr.status === 403)) setConfigError(apiErr);
            onError(apiErr?.message || 'Could not start the reel. Check your connection and try again.');
        } finally {
            setSubmitting(false);
        }
    };

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setFormError(null);
        if (!config) return;
        if (photos.length < config.minImages) return setFormError(`Add at least ${config.minImages} photos.`);

        const fd = settingsForm();
        // Repeated field, in play order.
        photos.forEach((f) => fd.append('images', f));
        await start(() => createReelJob(fd), setFormError);
    };

    // Makes the open reel again from its saved photos and AI clips, with the form's current settings.
    const retry = async () => {
        if (!jobId) return;
        setRetryError(null);
        const sourceId = jobId;
        await start(() => retryReelJob(sourceId, settingsForm()), setRetryError);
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
                        Turn your product photos into an Instagram reel ({config?.reelSeconds ?? 11} seconds). AI adds the motion.
                    </p>
                </div>
                {config && (
                    <span className={`px-3 py-1 rounded-full text-xs font-bold ${config.mock ? 'bg-yellow-100 text-yellow-800' : 'bg-green-100 text-green-800'}`}>
                        {config.mock ? 'Test mode: no AI, no cost' : `AI mode: about ${usd(estimatedCost)} per reel`}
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
                            <div>
                                <h2 className="text-lg font-black text-gray-900">1. Photos</h2>
                                <p className="text-xs text-gray-500 mt-1">
                                    {config
                                        ? `Add ${config.minImages}–${config.maxImages} photos. Each one becomes a clip, played in this order.`
                                        : 'Each photo becomes a clip, played in this order.'}{' '}
                                    Vertical photos fill the frame best; others get a soft blurred border.
                                </p>
                            </div>
                            {config ? (
                                <PhotoPicker
                                    files={photos}
                                    max={config.maxImages}
                                    aiCount={config.aiClips}
                                    disabled={busy}
                                    onChange={(f) => { setPhotos(f); setFormError(null); }}
                                    onError={setFormError}
                                />
                            ) : (
                                <p className="text-sm text-gray-400">{configError ? 'Unavailable until the settings load.' : 'Loading…'}</p>
                            )}
                            {config && !config.mock && (
                                <p className="text-xs text-gray-500">
                                    {config.aiClips === 0
                                        ? 'All photos get a free zoom/pan.'
                                        : `${config.aiClips === 1 ? 'Photo 1 gets' : `Photos 1–${config.aiClips} get`} AI motion (about ${usd(config.aiClipCostUsd)} each); the rest get a free zoom/pan. Put your best photo first.`}
                                </p>
                            )}
                        </section>

                        <section className="md-card p-5 space-y-5">
                            <h2 className="text-lg font-black text-gray-900">2. Logo and music</h2>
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

                        <section className="md-card p-5 space-y-4">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <h2 className="text-lg font-black text-gray-900">3. Shop now ending</h2>
                                    <p className="text-xs text-gray-500 mt-1">
                                        The last {config?.endCard?.seconds ?? 2.5} seconds: your logo, the website and the button text fade in over the reel's last scene.
                                    </p>
                                </div>
                                <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
                                    <input type="checkbox" checked={endCard} onChange={(e) => setEndCard(e.target.checked)} className="w-4 h-4" />
                                    Add ending
                                </label>
                            </div>
                            {endCard && (
                                <div className="flex flex-col sm:flex-row gap-5">
                                    <div className="flex-1 space-y-4">
                                        <div className="space-y-2">
                                            <span className={label}>Website</span>
                                            <input
                                                type="text"
                                                value={endWebsite}
                                                maxLength={config?.endCard?.maxWebsiteChars ?? 40}
                                                onChange={(e) => setEndWebsite(e.target.value)}
                                                placeholder={config?.endCard?.website ?? 'aniayu.in'}
                                                className="md-input"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <span className={label}>Button text</span>
                                            <input
                                                type="text"
                                                value={endLabel}
                                                maxLength={config?.endCard?.maxLabelChars ?? 20}
                                                onChange={(e) => setEndLabel(e.target.value)}
                                                placeholder={config?.endCard?.label ?? 'Shop now'}
                                                className="md-input"
                                            />
                                        </div>
                                        {!logo && (
                                            <p className="text-xs text-gray-500">Upload a logo above to show it at the top of the ending.</p>
                                        )}
                                    </div>
                                    <EndCardPreview
                                        backgroundUrl={lastPhotoUrl}
                                        logoUrl={logoUrl}
                                        website={endWebsite.trim() || config?.endCard?.website || 'aniayu.in'}
                                        label={endLabel.trim() || config?.endCard?.label || 'Shop now'}
                                    />
                                </div>
                            )}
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
                    <ReelPreview
                        job={job}
                        stalled={stalled}
                        photoUrl={firstPhotoUrl}
                        logoUrl={logoUrl}
                        logoPosition={logoPosition}
                        logoScale={logoScale}
                        onReset={reset}
                        onRetry={retry}
                        retrying={submitting}
                        retryError={retryError}
                    />
                    <RecentReels reels={recent} activeId={jobId} activeJob={job} onOpen={openReel} onChange={refreshRecent} />
                </aside>
            </div>
        </div>
    );
}
