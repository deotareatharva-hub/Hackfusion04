import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { MapPinned, RefreshCw } from "lucide-react";
import api from "../../services/api";
import Button from "../common/Button";
import Notice from "../common/Notice";
import { useLocale } from "../../context/LocaleContext";

const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";

let leafletPromise;
function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (!leafletPromise) {
        leafletPromise = new Promise((resolve, reject) => {
            if (!document.querySelector('link[data-leaflet="true"]')) {
                const link = document.createElement("link");
                link.rel = "stylesheet";
                link.href = LEAFLET_CSS;
                link.dataset.leaflet = "true";
                document.head.appendChild(link);
            }
            const existing = document.querySelector('script[data-leaflet="true"]');
            if (existing) {
                existing.addEventListener("load", () => resolve(window.L), { once: true });
                existing.addEventListener("error", reject, { once: true });
                if (window.L) resolve(window.L);
                return;
            }
            const script = document.createElement("script");
            script.src = LEAFLET_JS;
            script.async = true;
            script.dataset.leaflet = "true";
            script.onload = () => resolve(window.L);
            script.onerror = () => reject(new Error("The map library could not be loaded."));
            document.body.appendChild(script);
        });
    }
    return leafletPromise;
}

const MARKER_COLORS = {
    pending: "#dc2626",
    in_progress: "#eab308",
    resolved: "#16a34a",
};

function GrievanceMap({ scope = "department", grievancePath = "/department-admin/grievances" }) {
    const { t } = useLocale();
    const mapElement = useRef(null);
    const mapRef = useRef(null);
    const layerRef = useRef(null);
    const fittedRef = useRef(false);
    const [markers, setMarkers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        const load = async () => {
            try {
                const response = await api.get("/api/incidents/map");
                if (active) {
                    setMarkers(Array.isArray(response.data?.markers) ? response.data.markers : []);
                    setError("");
                }
            } catch (err) {
                if (active) setError(err.response?.data?.detail || err.message || "Unable to load grievance map.");
            } finally {
                if (active) setLoading(false);
            }
        };
        load();
        const timer = window.setInterval(load, 30000);
        return () => {
            active = false;
            window.clearInterval(timer);
        };
    }, []);

    useEffect(() => {
        let active = true;
        loadLeaflet().then((L) => {
            if (!active || !mapElement.current || mapRef.current) return;
            const map = L.map(mapElement.current, { scrollWheelZoom: false }).setView([20.5937, 78.9629], 5);
            L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
                maxZoom: 19,
                attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
            }).addTo(map);
            mapRef.current = map;
            layerRef.current = L.layerGroup().addTo(map);
        }).catch((err) => {
            if (active) setError(err.message || "Unable to initialize the map.");
        });
        return () => {
            active = false;
            if (mapRef.current) {
                mapRef.current.remove();
                mapRef.current = null;
                layerRef.current = null;
            }
        };
    }, []);

    useEffect(() => {
        const L = window.L;
        if (!L || !mapRef.current || !layerRef.current) return;
        layerRef.current.clearLayers();
        const bounds = [];
        markers.forEach((marker) => {
            const lat = Number(marker.latitude);
            const lng = Number(marker.longitude);
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
            const color = MARKER_COLORS[marker.marker_status] || MARKER_COLORS.pending;
            const point = L.circleMarker([lat, lng], {
                radius: 9,
                color,
                fillColor: color,
                fillOpacity: 0.9,
                weight: 2,
            });
            const popup = document.createElement("div");
            const reference = document.createElement("strong");
            reference.textContent = marker.reference;
            const title = document.createElement("p");
            title.textContent = marker.title || "Grievance";
            title.style.margin = "4px 0";
            const status = document.createElement("small");
            status.textContent = String(marker.status || "submitted").replaceAll("_", " ");
            const link = document.createElement("a");
            link.href = `${grievancePath}/${marker.id}`;
            link.textContent = "Open grievance";
            link.style.display = "block";
            link.style.marginTop = "6px";
            popup.append(reference, title, status, link);
            point.bindPopup(popup).addTo(layerRef.current);
            bounds.push([lat, lng]);
        });
        if (bounds.length && !fittedRef.current) {
            mapRef.current.fitBounds(bounds, { padding: [28, 28], maxZoom: 14 });
            fittedRef.current = true;
        }
        if (!bounds.length && !fittedRef.current) {
            mapRef.current.setView([20.5937, 78.9629], 5);
        }
    }, [markers, grievancePath]);

    return (
        <section className="rounded-2xl border border-beige bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                <div>
                    <div className="flex items-center gap-2 text-slate-800">
                        <MapPinned size={19} className="text-sage" />
                        <h2 className="text-lg font-bold">{t("Grievance Map")}</h2>
                    </div>
                    <p className="mt-1 text-sm text-slate-500">
                        {scope === "officer"
                            ? t("GPS-tagged grievances assigned to you.")
                            : t("GPS-tagged grievances reported to your department.")}
                        {" "}{t("Markers refresh every 30 seconds.")}
                    </p>
                </div>
                <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => window.location.reload()}>
                    {t("Refresh")}
                </Button>
            </div>
            <div className="mb-3 flex flex-wrap gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-red-600" />{t("Pending")}</span>
                <span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-yellow-500" />{t("Assigned / In progress")}</span>
                <span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-green-600" />{t("Resolved (visible for 1 minute)")}</span>
            </div>
            {error && <Notice tone="warn">{error}</Notice>}
            <div ref={mapElement} className="z-0 h-[420px] w-full overflow-hidden rounded-xl border border-beige bg-slate-100" />
            <p className="mt-2 text-xs text-slate-400">
                {loading ? t("Loading map data…") : t("Only grievances with GPS coordinates are shown. Sensitive and identity-hidden cases are excluded from precise mapping.")}
            </p>
            {!loading && markers.length === 0 && (
                <p className="mt-2 text-sm text-slate-500">{t("No GPS-tagged grievances are currently available for this view.")}</p>
            )}
        </section>
    );
}

export default GrievanceMap;
