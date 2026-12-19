import L from "leaflet";
import "leaflet/dist/leaflet.css";
import Supercluster from "supercluster";
import { useEffect, useRef } from "react";
import { change, params, key, paint, type Station } from "./data";
export default function StationMap({ rows }: { rows: Station[] }) {
  const full = useRef<() => void>(() => {});
  const div = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const q = params();
    const pos = q.pos?.split(",").map(Number);
    const center =
      pos?.length === 3 &&
      pos.every(Number.isFinite) &&
      Math.abs(pos[0]) < 86 &&
      Math.abs(pos[1]) <= 180 &&
      pos[2] >= 1 &&
      pos[2] <= 18
        ? pos
        : null;
    const map = L.map(div.current!, {
      preferCanvas: true,
      maxZoom: 18,
    }).setView(
      center?.length === 3 && center.every(Number.isFinite)
        ? [center[0], center[1]]
        : [46.6, 10.1],
      center?.[2] || 7,
    );
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      maxZoom: 18,
    }).addTo(map);
    const layer = L.layerGroup().addTo(map);
    const index = new Supercluster<{ id: number }>({
      radius: 140,
      maxZoom: 17,
    });
    const points = rows.flatMap((r, id) =>
      r.Lat || r.Lon
        ? [
            {
              type: "Feature" as const,
              geometry: { type: "Point" as const, coordinates: [r.Lon, r.Lat] },
              properties: { id },
            },
          ]
        : [],
    );
    index.load(points);
    full.current = () => {
      if (points.length)
        map.fitBounds(
          L.latLngBounds(
            points.map((p) =>
              L.latLng(p.geometry.coordinates[1], p.geometry.coordinates[0]),
            ),
          ),
          { maxZoom: 13, padding: [20, 20] },
        );
    };
    if (!center && points.length < 1000) full.current();
    function draw() {
      const b = map.getBounds(),
        z = map.getZoom(),
        c = map.getCenter();
      const query = new URLSearchParams(location.hash.slice(1));
      query.set("pos", [c.lat.toFixed(5), c.lng.toFixed(5), z].join(","));
      history.replaceState(null, "", "#" + query);
      layer.clearLayers();
      for (const point of index.getClusters(
        [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
        z,
      )) {
        const [lng, lat] = point.geometry.coordinates,
          p = point.properties;
        if ("cluster" in p) {
          L.marker([lat, lng], {
            icon: L.divIcon({
              className: "cluster",
              html: p.point_count.toLocaleString("en-US", {
                notation: "compact",
                maximumFractionDigits: 1,
              }),
              iconSize: [38, 38],
            }),
            title: p.point_count.toLocaleString("en-US") + " stations",
          })
            .on("click", () =>
              map.setView(
                [lat, lng],
                index.getClusterExpansionZoom(p.cluster_id),
              ),
            )
            .addTo(layer);
        } else {
          const r = rows[p.id];
          const title = document.createElement("span");
          title.textContent = (r.Name || r.Code) + " · " + r.Status;
          L.circleMarker([lat, lng], {
            radius: 6,
            color: "#fff",
            weight: 1,
            fillColor: paint(r.Status),
            fillOpacity: 1,
          })
            .bindTooltip(title)
            .on("click", () => change({ id: key(r) }))
            .addTo(layer);
        }
      }
    }
    draw();
    map.on("moveend", draw);
    return () => {
      // Removal ends a running movement, which would draw on a detached map.
      map.off("moveend", draw);
      map.stop();
      // Markers removed after their canvas would still ask it to redraw.
      layer.clearLayers();
      map.remove();
    };
  }, [rows]);
  return (
    <>
      <div className="map" ref={div} />
      <p>
        <button onClick={() => full.current()}>Show full extent</button> Only
        stations with valid coordinates appear. Select a cluster to zoom or a
        point to inspect its streams.
      </p>
    </>
  );
}
