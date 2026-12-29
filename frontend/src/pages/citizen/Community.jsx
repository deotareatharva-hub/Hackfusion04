import { useCallback, useEffect, useState } from "react";
import { Heart, MapPin, RefreshCw, ThumbsDown, ThumbsUp, Users, Image as ImageIcon } from "lucide-react";
import api from "../../services/api";
import Button from "../../components/common/Button";
import { EmptyState, ErrorState } from "../../components/common/States";
import { LoadingState } from "../../components/common/Loading";

function CommunityPhoto({ postId }) {
    const [src, setSrc] = useState("");
    useEffect(() => {
        let active = true;
        let objectUrl = "";
        api.get(`/api/community/posts/${postId}/photo`, { responseType: "blob" })
            .then(({ data }) => {
                objectUrl = URL.createObjectURL(data);
                if (active) setSrc(objectUrl);
            })
            .catch(() => {});
        return () => {
            active = false;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [postId]);
    return src ? (
        <img src={src} alt="Officer's approved completion evidence" className="h-56 w-full rounded-xl object-cover" />
    ) : (
        <div className="flex h-56 items-center justify-center rounded-xl bg-sage-light/15 text-sage">
            <ImageIcon size={34} />
        </div>
    );
}

function Community() {
    const [radius, setRadius] = useState(5);
    const [location, setLocation] = useState(null);
    const [locationError, setLocationError] = useState("");
    const [posts, setPosts] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [voting, setVoting] = useState(null);

    const requestLocation = useCallback(() => {
        setLocationError("");
        if (!navigator.geolocation) {
            setLocationError("Location access is not supported by this browser.");
            return;
        }
        navigator.geolocation.getCurrentPosition(
            (position) => setLocation({
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
            }),
            () => setLocationError("Location permission is needed to show verified work near you. You can enable it in browser settings and try again."),
            { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 }
        );
    }, []);

    const loadFeed = useCallback(async () => {
        if (!location) return;
        setLoading(true);
        setError("");
        try {
            const response = await api.get("/api/community/feed", {
                params: { ...location, radius_km: radius },
            });
            setPosts(response.data.posts || []);
        } catch (err) {
            setError(err.response?.data?.detail || "Could not load the community feed.");
        } finally {
            setLoading(false);
        }
    }, [location, radius]);

    useEffect(() => { requestLocation(); }, [requestLocation]);
    useEffect(() => { loadFeed(); }, [loadFeed]);

    const vote = async (post, value) => {
        if (!location) return;
        setVoting(post.id);
        setError("");
        try {
            await api.post(`/api/community/posts/${post.id}/feedback`, {
                vote: value,
                ...location,
                radius_km: radius,
            });
            await loadFeed();
        } catch (err) {
            setError(err.response?.data?.detail || "Your feedback could not be saved.");
        } finally {
            setVoting(null);
        }
    };

    return (
        <div className="space-y-6">
            <section className="rounded-3xl border border-sage/15 bg-white p-6 shadow-sm sm:p-8">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="max-w-2xl">
                        <span className="inline-flex items-center gap-2 rounded-full bg-sage-light/20 px-3 py-1.5 text-xs font-semibold text-sage">
                            <Users size={14} /> Local impact feed
                        </span>
                        <h1 className="mt-3 text-2xl font-bold text-slate-900 sm:text-3xl">Community</h1>
                        <p className="mt-2 text-sm leading-6 text-slate-600">
                            See public-service work completed nearby. Every update is published only after the responsible department admin approves the officer's resolution.
                        </p>
                    </div>
                    <Button variant="secondary" icon={RefreshCw} onClick={loadFeed} loading={loading}>Refresh</Button>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl bg-cream/70 p-4">
                    <MapPin size={19} className="text-sage" />
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-800">{location ? "Showing work around your current location" : "Location permission required"}</p>
                        <p className="mt-0.5 text-xs text-slate-500">Your coordinates are used to calculate nearby posts and are not saved to your profile.</p>
                    </div>
                    {!location && <Button size="sm" onClick={requestLocation}>Share location</Button>}
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                        Radius
                        <select value={radius} onChange={(event) => setRadius(Number(event.target.value))} className="rounded-lg border border-beige bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-sage">
                            {[2, 5, 10, 15, 25].map((km) => <option key={km} value={km}>{km} km</option>)}
                        </select>
                    </label>
                </div>
                {locationError && <p className="mt-3 text-sm text-rose-600">{locationError}</p>}
            </section>

            {error && <ErrorState message={error} onRetry={loadFeed} />}
            {loading && posts.length === 0 ? <LoadingState message="Finding verified work near you…" /> :
                !location ? null :
                posts.length === 0 ? (
                    <EmptyState icon={Heart} title="No approved community updates nearby" message={`There are no published resolution updates within ${radius} km yet. Try a wider radius later.`} />
                ) : (
                    <div className="grid gap-5 lg:grid-cols-2">
                        {posts.map((post) => (
                            <article key={post.id} className="overflow-hidden rounded-2xl border border-beige bg-white p-4 shadow-sm sm:p-5">
                                {post.photo_url && <CommunityPhoto postId={post.id} />}
                                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                                    <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">Department approved</span>
                                    <span className="text-xs text-slate-500">{post.distance_km} km away</span>
                                </div>
                                <p className="mt-3 text-xs font-bold uppercase tracking-wide text-sage">{post.reference}</p>
                                <h2 className="mt-1 text-lg font-bold text-slate-900">{post.title}</h2>
                                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{post.message}</p>
                                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-beige pt-4">
                                    <div className="flex gap-2 text-xs text-slate-500">
                                        <span className="inline-flex items-center gap-1"><ThumbsUp size={14} /> {post.helpful_count}</span>
                                        <span className="inline-flex items-center gap-1"><ThumbsDown size={14} /> {post.not_satisfactory_count}</span>
                                    </div>
                                    <div className="flex gap-2">
                                        <button disabled={voting === post.id} onClick={() => vote(post, "helpful")} className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${post.my_vote === "helpful" ? "border-emerald-600 bg-emerald-600 text-white" : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"}`}>
                                            <ThumbsUp size={14} /> Helpful
                                        </button>
                                        <button disabled={voting === post.id} onClick={() => vote(post, "not_satisfactory")} className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${post.my_vote === "not_satisfactory" ? "border-rose-600 bg-rose-600 text-white" : "border-rose-200 text-rose-700 hover:bg-rose-50"}`}>
                                            <ThumbsDown size={14} /> Not satisfactory
                                        </button>
                                    </div>
                                </div>
                                <p className="mt-3 text-[11px] text-slate-400">You can change your feedback later. One active vote per post.</p>
                            </article>
                        ))}
                    </div>
                )
            }
        </div>
    );
}

export default Community;
