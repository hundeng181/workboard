import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Check,
  Crosshair,
  ExternalLink,
  KeyRound,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  Search,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BoardSettings,
  Member,
  PlaceCategory,
  PlaceItem,
} from '../../types/board';
import {
  buildNaverMapExternalUrl,
  loadNaverMapsSdk,
  parseNaverClientKeyInput,
  resolveNaverMapKey,
  searchKoreaLocation,
  subscribeNaverMapAuthFailure,
  type GeoSearchCandidate,
  type NaverMapInstance,
  type NaverMarkerInstance,
} from '../../utils/naverMapLoader';
import { ConfirmDialog } from '../common/ConfirmDialog';

interface PlacesTabViewProps {
  places: PlaceItem[];
  members: Member[];
  currentUser: Member;
  settings: BoardSettings;
  isOwnerAdmin: boolean;
  canManagePlaces: boolean; // owner 또는 sub_admin
  onSavePlace: (place: PlaceItem) => void;
  onDeletePlace: (placeId: string) => void;
  onToggleLikePlace: (placeId: string, memberId: string) => void;
  onUpdateSettings: (next: BoardSettings) => void;
  onNotify: (msg: string) => void;
}

export const PLACE_CATEGORIES: PlaceCategory[] = [
  '한식',
  '고기·회식',
  '중식',
  '일식',
  '양식',
  '분식·간편',
  '카페·디저트',
  '기타',
];

const CATEGORY_COLOR_MAP: Record<PlaceCategory, string> = {
  한식: '#5b7047',
  '고기·회식': '#c6554b',
  중식: '#cc862c',
  일식: '#487aa1',
  양식: '#7a5c9e',
  '분식·간편': '#d17b49',
  '카페·디저트': '#3d8b8a',
  기타: '#6e7865',
};

const DEFAULT_SEOUL_CENTER = {
  lat: 37.5665,
  lng: 126.978,
  zoom: 15,
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildMarkerPillHtml(place: PlaceItem, isSelected: boolean): string {
  const dotColor = CATEGORY_COLOR_MAP[place.category] || '#5b7047';
  const activeClass = isSelected ? ' map-pin-pill--selected' : '';
  return `<div class="map-pin-pill${activeClass}" title="${escapeHtml(
    `${place.name} (${place.createdByName} 마킹)`
  )}"><span class="map-pin-dot" style="background:${dotColor}"></span><span class="map-pin-name">${escapeHtml(
    place.name
  )}</span><span class="map-pin-who">· ${escapeHtml(place.createdByName)}</span></div>`;
}

export const PlacesTabView: React.FC<PlacesTabViewProps> = ({
  places,
  currentUser,
  settings,
  isOwnerAdmin,
  canManagePlaces,
  onSavePlace,
  onDeletePlace,
  onToggleLikePlace,
  onUpdateSettings,
  onNotify,
}) => {
  const initialCenter = useMemo(() => {
    if (
      settings.mapDefaultCenter &&
      Number.isFinite(settings.mapDefaultCenter.lat) &&
      Number.isFinite(settings.mapDefaultCenter.lng)
    ) {
      return {
        lat: settings.mapDefaultCenter.lat,
        lng: settings.mapDefaultCenter.lng,
        zoom: settings.mapDefaultCenter.zoom || 15,
      };
    }
    if (places.length > 0) {
      return {
        lat: places[0].lat,
        lng: places[0].lng,
        zoom: 15,
      };
    }
    return DEFAULT_SEOUL_CENTER;
  }, [settings.mapDefaultCenter, places]);

  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number }>({
    lat: initialCenter.lat,
    lng: initialCenter.lng,
  });
  const [mapZoom, setMapZoom] = useState<number>(initialCenter.zoom);
  const [isMapExpanded, setIsMapExpanded] = useState<boolean>(false);

  // 지도 엔진 상태 ('naver' | 'fallback')
  const resolvedNaverKey = useMemo(
    () => resolveNaverMapKey(settings.naverMapClientId),
    [settings.naverMapClientId]
  );
  const [naverReady, setNaverReady] = useState<boolean>(false);
  const [naverAuthFailed, setNaverAuthFailed] = useState<boolean>(false);
  const [isKeySetupOpen, setIsKeySetupOpen] = useState<boolean>(false);
  const [keyDraftInput, setKeyDraftInput] = useState<string>(
    settings.naverMapClientId ?? ''
  );

  // 마커 찍기 모드 & 선택/편집 모달 상태
  const [isPinDropMode, setIsPinDropMode] = useState<boolean>(false);
  const isPinDropModeRef = useRef<boolean>(false);
  isPinDropModeRef.current = isPinDropMode;

  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [pendingDeletePlace, setPendingDeletePlace] = useState<PlaceItem | null>(
    null
  );

  // 마커 추가/수정 폼 모달 상태
  const [formModal, setFormModal] = useState<{
    open: boolean;
    editingPlace: PlaceItem | null;
    lat: number;
    lng: number;
    name: string;
    category: PlaceCategory;
    featureNote: string;
    addressHint: string;
    naverMapUrl: string;
  }>({
    open: false,
    editingPlace: null,
    lat: initialCenter.lat,
    lng: initialCenter.lng,
    name: '',
    category: '한식',
    featureNote: '',
    addressHint: '',
    naverMapUrl: '',
  });

  // 지역·역 검색 상태
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearchingGeo, setIsSearchingGeo] = useState<boolean>(false);
  const [geoCandidates, setGeoCandidates] = useState<GeoSearchCandidate[]>([]);

  // 필터 상태
  const [filterCategory, setFilterCategory] = useState<PlaceCategory | 'ALL'>('ALL');
  const [filterAuthorId, setFilterAuthorId] = useState<string>('ALL');

  // 지도 컨테이너 및 인스턴스 Ref
  const naverContainerRef = useRef<HTMLDivElement | null>(null);
  const naverMapRef = useRef<NaverMapInstance | null>(null);
  const naverMarkersRef = useRef<NaverMarkerInstance[]>([]);
  const naverClickListenerRef = useRef<unknown>(null);

  const leafletContainerRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const leafletMarkersLayerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    setKeyDraftInput(settings.naverMapClientId ?? '');
  }, [settings.naverMapClientId]);

  const openCreateModalAtCoords = useCallback(
    (lat: number, lng: number, presetHint?: string) => {
      setIsPinDropMode(false);
      setFormModal({
        open: true,
        editingPlace: null,
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        name: '',
        category: '한식',
        featureNote: '',
        addressHint: presetHint ?? '',
        naverMapUrl: '',
      });
    },
    []
  );

  const openEditModal = (place: PlaceItem) => {
    setFormModal({
      open: true,
      editingPlace: place,
      lat: place.lat,
      lng: place.lng,
      name: place.name,
      category: place.category,
      featureNote: place.featureNote,
      addressHint: place.addressHint ?? '',
      naverMapUrl: place.naverMapUrl ?? '',
    });
  };

  // 1) 네이버 지도 SDK 로드 및 인증 실패 감지
  useEffect(() => {
    if (!resolvedNaverKey.clientId) {
      setNaverReady(false);
      setNaverAuthFailed(false);
      return;
    }

    let cancelled = false;
    setNaverAuthFailed(false);

    const unsubFailure = subscribeNaverMapAuthFailure(() => {
      if (cancelled) return;
      setNaverAuthFailed(true);
      setNaverReady(false);
    });

    loadNaverMapsSdk(resolvedNaverKey)
      .then(() => {
        if (!cancelled) {
          setNaverReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setNaverAuthFailed(true);
          setNaverReady(false);
        }
      });

    return () => {
      cancelled = true;
      unsubFailure();
    };
  }, [resolvedNaverKey]);

  const useNaverEngine = Boolean(
    resolvedNaverKey.clientId && naverReady && !naverAuthFailed
  );

  // 2) 네이버 지도 인스턴스 초기화 및 클릭(마커 찍기) 이벤트 바인딩
  useEffect(() => {
    if (!useNaverEngine || !naverContainerRef.current || !window.naver?.maps) {
      return;
    }

    const nmaps = window.naver.maps;
    const centerLatLng = new nmaps.LatLng(mapCenter.lat, mapCenter.lng);
    const map = new nmaps.Map(naverContainerRef.current, {
      center: centerLatLng,
      zoom: mapZoom,
      zoomControl: false,
      mapDataControl: false,
      scaleControl: false,
      logoControl: true,
    });
    naverMapRef.current = map;

    const clickHandle = nmaps.Event.addListener(map, 'click', (e) => {
      if (!e?.coord) return;
      const lat = e.coord.lat();
      const lng = e.coord.lng();
      setMapCenter({ lat, lng });
      if (isPinDropModeRef.current) {
        openCreateModalAtCoords(lat, lng);
      }
    });
    naverClickListenerRef.current = clickHandle;

    return () => {
      if (naverClickListenerRef.current && window.naver?.maps) {
        window.naver.maps.Event.removeListener(naverClickListenerRef.current);
      }
      for (const mk of naverMarkersRef.current) {
        mk.setMap(null);
      }
      naverMarkersRef.current = [];
      if (naverMapRef.current?.destroy) {
        try {
          naverMapRef.current.destroy();
        } catch {
          // ignore destroy cleanup error
        }
      }
      naverMapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useNaverEngine, isMapExpanded]);

  // 3) Leaflet 폴백 인터랙티브 지도 초기화 (네이버 API 키 입력 전에도 즉시 마커 찍기/확인 동작)
  useEffect(() => {
    if (useNaverEngine || !leafletContainerRef.current) {
      return;
    }

    const map = L.map(leafletContainerRef.current, {
      center: [mapCenter.lat, mapCenter.lng],
      zoom: mapZoom,
      zoomControl: false,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OSM',
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    leafletMapRef.current = map;
    leafletMarkersLayerRef.current = layerGroup;

    map.on('click', (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      setMapCenter({ lat, lng });
      if (isPinDropModeRef.current) {
        openCreateModalAtCoords(lat, lng);
      }
    });

    map.on('moveend', () => {
      const c = map.getCenter();
      setMapCenter({ lat: c.lat, lng: c.lng });
      setMapZoom(map.getZoom());
    });

    setTimeout(() => {
      map.invalidateSize();
    }, 60);

    return () => {
      map.remove();
      leafletMapRef.current = null;
      leafletMarkersLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useNaverEngine, isMapExpanded]);

  // 필터링된 맛집 목록
  const filteredPlaces = useMemo(() => {
    return places
      .filter((p) => {
        if (filterCategory !== 'ALL' && p.category !== filterCategory) {
          return false;
        }
        if (filterAuthorId !== 'ALL' && p.createdBy !== filterAuthorId) {
          return false;
        }
        return true;
      })
      .slice()
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  }, [places, filterCategory, filterAuthorId]);

  // 마킹에 참여한 팀원 목록 (필터 칩용)
  const authorsInPlaces = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of places) {
      if (!map.has(p.createdBy)) {
        map.set(p.createdBy, p.createdByName);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [places]);

  // 4) 네이버 지도 마커 동기화 (상호명 · 마킹한 사람 표시)
  useEffect(() => {
    if (!useNaverEngine || !naverMapRef.current || !window.naver?.maps) return;
    const nmaps = window.naver.maps;
    const map = naverMapRef.current;

    for (const oldMk of naverMarkersRef.current) {
      oldMk.setMap(null);
    }
    naverMarkersRef.current = [];

    for (const place of filteredPlaces) {
      const isSelected = place.id === selectedPlaceId;
      const marker = new nmaps.Marker({
        position: new nmaps.LatLng(place.lat, place.lng),
        map,
        title: `${place.name} (${place.createdByName})`,
        zIndex: isSelected ? 200 : 100,
        icon: {
          content: buildMarkerPillHtml(place, isSelected),
          anchor: new nmaps.Point(16, 26),
        },
      });

      nmaps.Event.addListener(marker, 'click', () => {
        setSelectedPlaceId(place.id);
        map.panTo(new nmaps.LatLng(place.lat, place.lng));
      });

      naverMarkersRef.current.push(marker);
    }
  }, [useNaverEngine, filteredPlaces, selectedPlaceId]);

  // 5) Leaflet 폴백 지도 마커 동기화 (상호명 · 마킹한 사람 표시)
  useEffect(() => {
    if (useNaverEngine || !leafletMapRef.current || !leafletMarkersLayerRef.current) {
      return;
    }

    const group = leafletMarkersLayerRef.current;
    group.clearLayers();

    for (const place of filteredPlaces) {
      const isSelected = place.id === selectedPlaceId;
      const icon = L.divIcon({
        className: 'leaflet-place-div-icon',
        html: buildMarkerPillHtml(place, isSelected),
        iconSize: [0, 0],
        iconAnchor: [14, 24],
      });

      const mk = L.marker([place.lat, place.lng], {
        icon,
        zIndexOffset: isSelected ? 500 : 100,
      });

      mk.on('click', () => {
        setSelectedPlaceId(place.id);
        leafletMapRef.current?.panTo([place.lat, place.lng]);
      });

      mk.addTo(group);
    }
  }, [useNaverEngine, filteredPlaces, selectedPlaceId]);

  const moveMapTo = useCallback(
    (lat: number, lng: number, nextZoom = 16) => {
      setMapCenter({ lat, lng });
      setMapZoom(nextZoom);

      if (useNaverEngine && naverMapRef.current && window.naver?.maps) {
        const latlng = new window.naver.maps.LatLng(lat, lng);
        naverMapRef.current.setCenter(latlng);
        naverMapRef.current.setZoom(nextZoom, true);
      } else if (leafletMapRef.current) {
        leafletMapRef.current.setView([lat, lng], nextZoom, { animate: true });
      }
    },
    [useNaverEngine]
  );

  const handleFocusPlace = (place: PlaceItem) => {
    setSelectedPlaceId(place.id);
    moveMapTo(place.lat, place.lng, 16);
  };

  // 내 현재 위치(GPS)로 이동
  const handleLocateMe = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onNotify('이 브라우저에서는 GPS 위치 기능을 지원하지 않습니다.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        moveMapTo(pos.coords.latitude, pos.coords.longitude, 16);
        onNotify('현재 위치로 지도를 이동했습니다.');
      },
      () => {
        onNotify('위치 권한이 거부되었거나 현재 위치를 확인할 수 없습니다.');
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  // 역·동네·주소 검색 이동
  const handleSearchArea = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      onNotify('이동할 역 이름이나 동네를 입력해 주세요.');
      return;
    }
    setIsSearchingGeo(true);
    setGeoCandidates([]);
    try {
      const results = await searchKoreaLocation(q);
      if (results.length === 0) {
        onNotify(`「${q}」 위치를 찾지 못했습니다. 역·동네 이름으로 검색해 보세요.`);
      } else if (results.length === 1) {
        moveMapTo(results[0].lat, results[0].lng, 16);
        onNotify(`「${results[0].shortLabel}」 주변으로 이동했습니다.`);
      } else {
        moveMapTo(results[0].lat, results[0].lng, 15);
        setGeoCandidates(results);
      }
    } catch {
      onNotify('위치 검색 중 네트워크 오류가 발생했습니다.');
    } finally {
      setIsSearchingGeo(false);
    }
  };

  // 현재 지도 중심을 우리 팀 기본 지역으로 고정 (관리자)
  const handleSaveDefaultCenter = () => {
    let lat = mapCenter.lat;
    let lng = mapCenter.lng;
    let zoom = mapZoom;

    if (useNaverEngine && naverMapRef.current) {
      const c = naverMapRef.current.getCenter();
      lat = c.lat();
      lng = c.lng();
      zoom = naverMapRef.current.getZoom();
    } else if (leafletMapRef.current) {
      const c = leafletMapRef.current.getCenter();
      lat = c.lat;
      lng = c.lng;
      zoom = leafletMapRef.current.getZoom();
    }

    onUpdateSettings({
      ...settings,
      mapDefaultCenter: {
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        zoom,
      },
    });
    onNotify('현재 지도 화면이 팀 기본 지역으로 저장되었습니다.');
  };

  // 현재 지도 중심 좌표에 바로 마커 등록 모달 열기 (모바일 원탭 보조)
  const handleDropAtCurrentCenter = () => {
    let lat = mapCenter.lat;
    let lng = mapCenter.lng;
    if (useNaverEngine && naverMapRef.current) {
      const c = naverMapRef.current.getCenter();
      lat = c.lat();
      lng = c.lng();
    } else if (leafletMapRef.current) {
      const c = leafletMapRef.current.getCenter();
      lat = c.lat;
      lng = c.lng;
    }
    openCreateModalAtCoords(lat, lng, searchQuery.trim() || undefined);
  };

  // 관리자 네이버 지도 Client ID 저장 (클라우드 Firestore로 전 팀원 실시간 동기화)
  const handleSaveNaverKey = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseNaverClientKeyInput(keyDraftInput);
    onUpdateSettings({
      ...settings,
      naverMapClientId: parsed.clientId,
    });
    setIsKeySetupOpen(false);
    if (parsed.clientId) {
      onNotify('네이버 지도 Client ID가 저장되었습니다. 네이버 지도를 불러옵니다.');
    } else {
      onNotify('네이버 지도 Client ID가 해제되어 기본 지도로 전환되었습니다.');
    }
  };

  // 맛집 마커 저장 (생성 / 수정)
  const handleSubmitPlaceForm = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = formModal.name.trim();
    const trimmedNote = formModal.featureNote.trim();

    if (!trimmedName) {
      onNotify('맛집 이름을 입력해 주세요.');
      return;
    }
    if (!trimmedNote) {
      onNotify('간단한 특징(대표 메뉴·분위기·팁 등)을 한 줄 적어 주세요.');
      return;
    }

    const editing = formModal.editingPlace;
    const savedItem: PlaceItem = editing
      ? {
          ...editing,
          name: trimmedName,
          category: formModal.category,
          featureNote: trimmedNote,
          addressHint: formModal.addressHint.trim() || undefined,
          naverMapUrl: formModal.naverMapUrl.trim() || undefined,
          lat: formModal.lat,
          lng: formModal.lng,
        }
      : {
          id: `place-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          name: trimmedName,
          category: formModal.category,
          featureNote: trimmedNote,
          addressHint: formModal.addressHint.trim() || undefined,
          naverMapUrl: formModal.naverMapUrl.trim() || undefined,
          lat: formModal.lat,
          lng: formModal.lng,
          createdBy: currentUser.id,
          createdByName: currentUser.name,
          likes: [currentUser.id],
          createdAt: new Date().toISOString(),
        };

    onSavePlace(savedItem);
    setSelectedPlaceId(savedItem.id);
    setFormModal((prev) => ({ ...prev, open: false, editingPlace: null }));
    moveMapTo(savedItem.lat, savedItem.lng, 16);
    onNotify(
      editing
        ? `「${savedItem.name}」 맛집 정보가 수정되었습니다.`
        : `「${savedItem.name}」 마커가 등록되었습니다 (${currentUser.name} 마킹).`
    );
  };

  const selectedPlace = useMemo(
    () => places.find((p) => p.id === selectedPlaceId) ?? null,
    [places, selectedPlaceId]
  );

  return (
    <section className="places-tab-pane" aria-label="팀 맛집 지도">
      {/* 1. 상단 컴팩트 검색 + 내 위치 + 마커 찍기 툴바 */}
      <div className="places-toolbar">
        <form className="places-search-form" onSubmit={handleSearchArea}>
          <div className="places-search-input-wrap">
            <Search size={12} className="places-search-icon" />
            <input
              id="places-area-search-input"
              type="text"
              className="places-search-input"
              placeholder="역·동네 이동 (예: 강남역, 판교)"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (geoCandidates.length > 0) setGeoCandidates([]);
              }}
            />
            {searchQuery && (
              <button
                type="button"
                className="places-search-clear"
                onClick={() => {
                  setSearchQuery('');
                  setGeoCandidates([]);
                }}
                aria-label="검색어 지우기"
              >
                <X size={11} />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="btn btn-secondary btn-xs"
            disabled={isSearchingGeo}
            style={{ padding: '0 7px', height: 27 }}
          >
            <span>{isSearchingGeo ? '...' : '이동'}</span>
          </button>
        </form>

        <div className="places-toolbar-actions">
          <button
            id="btn-places-gps"
            type="button"
            className="btn btn-secondary btn-xs"
            style={{ padding: '0 6px', height: 27 }}
            onClick={handleLocateMe}
            title="내 현재 위치로 지도 이동"
            aria-label="내 현재 위치"
          >
            <LocateFixed size={12} />
          </button>

          <button
            id="btn-toggle-pin-mode"
            type="button"
            className={`btn btn-xs ${
              isPinDropMode ? 'btn-danger' : 'btn-primary'
            }`}
            style={{ padding: '0 8px', height: 27 }}
            onClick={() => setIsPinDropMode((v) => !v)}
          >
            {isPinDropMode ? <X size={12} /> : <Plus size={12} />}
            <span>{isPinDropMode ? '취소' : '마커 찍기'}</span>
          </button>
        </div>
      </div>

      {/* 검색 후보 드롭다운 (여러 지역이 검색된 경우) */}
      {geoCandidates.length > 1 && (
        <div className="places-geo-candidates">
          {geoCandidates.map((cand, idx) => (
            <button
              key={`${cand.lat}-${cand.lng}-${idx}`}
              type="button"
              className="places-geo-cand-btn"
              onClick={() => {
                moveMapTo(cand.lat, cand.lng, 16);
                setGeoCandidates([]);
                onNotify(`「${cand.shortLabel}」 주변으로 이동했습니다.`);
              }}
            >
              <MapPin size={11} />
              <span>{cand.displayName}</span>
            </button>
          ))}
        </div>
      )}

      {/* 관리자용 네이버 지도 Dynamic Map Client ID 연결 패널 (미연결 또는 인증 오류 시 안내) */}
      {isOwnerAdmin && (!useNaverEngine || isKeySetupOpen) && (
        <div className="places-naver-key-bar">
          <div className="places-naver-key-row">
            <span className="places-naver-key-status">
              <KeyRound size={11} />
              <span>
                {naverAuthFailed
                  ? '네이버 지도 인증 확인 필요 (Web 서비스 URL 또는 Client ID 확인)'
                  : resolvedNaverKey.clientId
                    ? '네이버 지도 불러오는 중...'
                    : '현재 기본 지도 사용 중 · 네이버 지도 키 연결 시 전환'}
              </span>
            </span>
            <button
              id="btn-open-naver-key-setup"
              type="button"
              className="btn btn-secondary btn-xs"
              style={{ height: 22, padding: '0 7px', fontSize: 10.5 }}
              onClick={() => setIsKeySetupOpen((v) => !v)}
            >
              <span>{isKeySetupOpen ? '닫기' : '네이버 지도 연결'}</span>
            </button>
          </div>

          {isKeySetupOpen && (
            <form className="places-naver-key-form" onSubmit={handleSaveNaverKey}>
              <div className="places-naver-key-guide">
                1) 네이버 클라우드 콘솔 → <b>Services &gt; Maps &gt; Application 등록</b>
                <br />
                2) <b>Web Dynamic Map</b> 선택 + Web 서비스 URL에{' '}
                <code>
                  {typeof window !== 'undefined'
                    ? window.location.origin
                    : 'https://hundeng181.github.io'}
                </code>{' '}
                등록
                <br />
                3) 발급된 <b>Client ID</b>를 아래에 입력하면 전 팀원 화면에 즉시 적용됩니다.
              </div>
              <div style={{ display: 'flex', gap: 5 }}>
                <input
                  id="input-naver-client-id"
                  type="text"
                  className="input-field"
                  style={{ fontSize: 11.5, padding: '4px 7px' }}
                  placeholder="네이버 Maps Client ID (ncpKeyId) 붙여넣기"
                  value={keyDraftInput}
                  onChange={(e) => setKeyDraftInput(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-primary btn-xs"
                  style={{ flexShrink: 0 }}
                >
                  <Check size={12} />
                  <span>적용</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* 2. 인터랙티브 지도 캔버스 (네이버 지도 v3 우선, 키 입력 전 Leaflet 실시간 폴백) */}
      <div
        className={`places-map-box ${
          isMapExpanded ? 'places-map-box--expanded' : ''
        } ${isPinDropMode ? 'places-map-box--pinning' : ''}`}
      >
        {useNaverEngine ? (
          <div
            id="naver-map-canvas"
            ref={naverContainerRef}
            className="places-map-canvas"
          />
        ) : (
          <div
            id="fallback-map-canvas"
            ref={leafletContainerRef}
            className="places-map-canvas"
          />
        )}

        {/* 좌상단 엔진 & 기본 위치 저장 배지 */}
        <div className="places-map-top-left">
          <span className="places-engine-badge">
            {useNaverEngine ? 'NAVER 지도' : '실시간 지도'}
          </span>
          {isOwnerAdmin && (
            <button
              type="button"
              className="places-map-float-btn"
              onClick={handleSaveDefaultCenter}
              title="현재 보고 있는 지도 위치를 팀 기본 위치로 지정"
            >
              기본위치 지정
            </button>
          )}
        </div>

        {/* 우상단 지도 크기 확대/축소 토글 */}
        <div className="places-map-top-right">
          <button
            type="button"
            className="places-map-float-btn"
            onClick={() => setIsMapExpanded((v) => !v)}
            title={isMapExpanded ? '지도 작게 보기' : '지도 크게 보기'}
          >
            {isMapExpanded ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
            <span>{isMapExpanded ? '작게' : '크게'}</span>
          </button>
        </div>

        {/* 마커 찍기 모드 활성화 시 지도 중심 조준선 + 원탭 등록 배너 */}
        {isPinDropMode && (
          <>
            <div className="places-center-crosshair" aria-hidden="true">
              <Crosshair size={20} />
            </div>
            <div className="places-pin-mode-banner">
              <span>지도에서 맛집 위치를 터치하세요</span>
              <button
                id="btn-drop-at-center"
                type="button"
                className="btn btn-primary btn-xs"
                style={{ height: 22, padding: '0 7px', fontSize: 10.5 }}
                onClick={handleDropAtCurrentCenter}
              >
                <MapPin size={11} />
                <span>중앙 위치에 찍기</span>
              </button>
            </div>
          </>
        )}

        {/* 지도 위 선택된 마커 미니 팝업 바 */}
        {!isPinDropMode && selectedPlace && (
          <div className="places-selected-overlay">
            <div className="places-selected-overlay__head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                <span
                  className="place-cat-badge"
                  style={{
                    backgroundColor:
                      CATEGORY_COLOR_MAP[selectedPlace.category] || '#5b7047',
                  }}
                >
                  {selectedPlace.category}
                </span>
                <strong className="places-selected-overlay__name">
                  {selectedPlace.name}
                </strong>
                <span className="place-author-pill">
                  📍 {selectedPlace.createdByName}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                style={{ width: 20, height: 20 }}
                onClick={() => setSelectedPlaceId(null)}
                aria-label="선택 닫기"
              >
                <X size={12} />
              </button>
            </div>
            <div className="places-selected-overlay__note">
              {selectedPlace.featureNote}
            </div>
            <div className="places-selected-overlay__actions">
              <a
                href={buildNaverMapExternalUrl(selectedPlace)}
                target="_blank"
                rel="noopener noreferrer"
                className="place-naver-link-btn"
              >
                <span>네이버지도 열기</span>
                <ExternalLink size={10} />
              </a>
            </div>
          </div>
        )}
      </div>

      {/* 3. 필터 바: 팀원별 마킹 / 음식 분류별 필터 */}
      <div className="places-filter-bar">
        <div className="places-filter-chips">
          <button
            type="button"
            className={`places-chip ${
              filterAuthorId === 'ALL' && filterCategory === 'ALL'
                ? 'places-chip--active'
                : ''
            }`}
            onClick={() => {
              setFilterAuthorId('ALL');
              setFilterCategory('ALL');
            }}
          >
            전체 ({places.length})
          </button>
          <button
            type="button"
            className={`places-chip ${
              filterAuthorId === currentUser.id ? 'places-chip--active' : ''
            }`}
            onClick={() =>
              setFilterAuthorId((prev) =>
                prev === currentUser.id ? 'ALL' : currentUser.id
              )
            }
          >
            내 마킹 ({places.filter((p) => p.createdBy === currentUser.id).length})
          </button>

          <select
            aria-label="분류 필터"
            className="places-mini-select"
            value={filterCategory}
            onChange={(e) =>
              setFilterCategory(e.target.value as PlaceCategory | 'ALL')
            }
          >
            <option value="ALL">분류 전체</option>
            {PLACE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          {authorsInPlaces.length > 1 && (
            <select
              aria-label="마킹한 팀원 필터"
              className="places-mini-select"
              value={filterAuthorId}
              onChange={(e) => setFilterAuthorId(e.target.value)}
            >
              <option value="ALL">팀원 전체</option>
              {authorsInPlaces.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} 추천
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* 4. 하단 맛집 카드 리스트 (누가 마킹했는지 + 간단한 특징 한눈에 표시) */}
      <div className="places-list-scroll">
        {filteredPlaces.length === 0 ? (
          <div className="places-empty-box">
            <MapPin size={20} style={{ color: 'var(--primary)' }} />
            <div style={{ fontWeight: 700, fontSize: 12.5 }}>
              {places.length === 0
                ? '아직 마킹된 우리 팀 맛집이 없습니다'
                : '선택한 필터 조건에 맞는 맛집이 없습니다'}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              상단 <b>[+ 마커 찍기]</b>를 누르고 지도를 터치해 근처 맛집과 간단한 특징을
              공유해 보세요!
            </div>
          </div>
        ) : (
          filteredPlaces.map((place) => {
            const isSelected = place.id === selectedPlaceId;
            const canEditThis =
              place.createdBy === currentUser.id || canManagePlaces;
            const likes = place.likes ?? [];
            const iLiked = likes.includes(currentUser.id);
            const catColor = CATEGORY_COLOR_MAP[place.category] || '#5b7047';

            return (
              <article
                key={place.id}
                data-place-card-id={place.id}
                className={`place-card ${
                  isSelected ? 'place-card--selected' : ''
                }`}
                onClick={() => handleFocusPlace(place)}
              >
                <div className="place-card__top">
                  <div className="place-card__title-group">
                    <span
                      className="place-cat-badge"
                      style={{ backgroundColor: catColor }}
                    >
                      {place.category}
                    </span>
                    <strong className="place-card__name">{place.name}</strong>
                    {place.addressHint && (
                      <span className="place-card__hint">
                        {place.addressHint}
                      </span>
                    )}
                  </div>

                  {/* 누가 마킹했는지 항상 강조 표시 */}
                  <span className="place-author-pill">
                    📍 {place.createdByName} 마킹
                  </span>
                </div>

                {/* 간단한 특징 메모 */}
                <div className="place-card__feature">{place.featureNote}</div>

                <div
                  className="place-card__bottom"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <button
                      type="button"
                      className={`place-like-btn ${
                        iLiked ? 'place-like-btn--active' : ''
                      }`}
                      onClick={() => onToggleLikePlace(place.id, currentUser.id)}
                    >
                      <ThumbsUp size={11} />
                      <span>추천 {likes.length}</span>
                    </button>

                    <a
                      href={buildNaverMapExternalUrl(place)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="place-naver-link-btn"
                    >
                      <span>네이버지도</span>
                      <ExternalLink size={10} />
                    </a>
                  </div>

                  {canEditThis && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        style={{ width: 23, height: 23 }}
                        onClick={() => openEditModal(place)}
                        title="맛집 정보 수정"
                        aria-label={`${place.name} 수정`}
                      >
                        <Pencil size={11} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        style={{ width: 23, height: 23, color: 'var(--danger)' }}
                        onClick={() => setPendingDeletePlace(place)}
                        title="맛집 마커 삭제"
                        aria-label={`${place.name} 삭제`}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* 5. 맛집 마커 등록/수정 컴팩트 모달 */}
      {formModal.open && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="place-modal-title"
          onClick={() =>
            setFormModal((prev) => ({ ...prev, open: false, editingPlace: null }))
          }
        >
          <div
            className="modal-panel"
            style={{ maxWidth: 356 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <h2 id="place-modal-title" className="modal-title">
                  {formModal.editingPlace ? '맛집 마커 수정' : '맛집 마커 등록'}
                </h2>
                <span className="place-author-pill">
                  📍{' '}
                  {formModal.editingPlace
                    ? formModal.editingPlace.createdByName
                    : currentUser.name}{' '}
                  마킹
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() =>
                  setFormModal((prev) => ({
                    ...prev,
                    open: false,
                    editingPlace: null,
                  }))
                }
                aria-label="닫기"
              >
                <X size={14} />
              </button>
            </div>

            <form className="modal-body" onSubmit={handleSubmitPlaceForm}>
              <div className="form-field">
                <label className="form-label" htmlFor="input-place-name">
                  맛집 이름 *
                </label>
                <input
                  id="input-place-name"
                  type="text"
                  className="input-field"
                  placeholder="예: 성수 소문난감자탕, 역삼 초밥집"
                  value={formModal.name}
                  onChange={(e) =>
                    setFormModal((prev) => ({ ...prev, name: e.target.value }))
                  }
                  autoFocus
                />
              </div>

              <div className="form-field">
                <span className="form-label">분류</span>
                <div className="place-cat-picker">
                  {PLACE_CATEGORIES.map((cat) => {
                    const active = formModal.category === cat;
                    const color = CATEGORY_COLOR_MAP[cat];
                    return (
                      <button
                        key={cat}
                        type="button"
                        className={`place-cat-choice ${
                          active ? 'place-cat-choice--active' : ''
                        }`}
                        style={
                          active
                            ? {
                                backgroundColor: color,
                                borderColor: color,
                                color: '#fff',
                              }
                            : undefined
                        }
                        onClick={() =>
                          setFormModal((prev) => ({ ...prev, category: cat }))
                        }
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="input-place-feature">
                  간단한 특징 (대표 메뉴·팁·주차 등) *
                </label>
                <textarea
                  id="input-place-feature"
                  className="textarea-field"
                  rows={2}
                  placeholder="예: 점심 제육볶음 가성비 최고 · 11시 40분 전 방문 추천"
                  value={formModal.featureNote}
                  onChange={(e) =>
                    setFormModal((prev) => ({
                      ...prev,
                      featureNote: e.target.value,
                    }))
                  }
                />
              </div>

              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label" htmlFor="input-place-hint">
                    위치 메모 (선택)
                  </label>
                  <input
                    id="input-place-hint"
                    type="text"
                    className="input-field"
                    placeholder="예: 강남역 3번출구 뒤"
                    value={formModal.addressHint}
                    onChange={(e) =>
                      setFormModal((prev) => ({
                        ...prev,
                        addressHint: e.target.value,
                      }))
                    }
                  />
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="input-place-url">
                    네이버지도 링크 (선택)
                  </label>
                  <input
                    id="input-place-url"
                    type="url"
                    className="input-field"
                    placeholder="https://naver.me/..."
                    value={formModal.naverMapUrl}
                    onChange={(e) =>
                      setFormModal((prev) => ({
                        ...prev,
                        naverMapUrl: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>

              <div
                style={{
                  fontSize: 10.5,
                  color: 'var(--text-muted)',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>
                  좌표: {formModal.lat.toFixed(5)}, {formModal.lng.toFixed(5)}
                </span>
                <span>지도 마커에 이름과 마킹한 사람이 함께 표시됩니다</span>
              </div>

              <div className="modal-footer" style={{ padding: '6px 0 0', border: 'none' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() =>
                    setFormModal((prev) => ({
                      ...prev,
                      open: false,
                      editingPlace: null,
                    }))
                  }
                >
                  취소
                </button>
                <button
                  id="btn-submit-place"
                  type="submit"
                  className="btn btn-primary btn-xs"
                >
                  <MapPin size={12} />
                  <span>{formModal.editingPlace ? '수정 저장' : '마커 저장'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. 마커 삭제 확인 커스텀 팝업 */}
      {pendingDeletePlace && (
        <ConfirmDialog
          title="맛집 마커 삭제"
          message={`「${pendingDeletePlace.name}」 마커를 삭제할까요?`}
          subMessage={`${pendingDeletePlace.createdByName} 님이 마킹한 맛집 정보가 지도에서 제거됩니다.`}
          confirmLabel="삭제"
          cancelLabel="취소"
          variant="danger"
          onConfirm={() => {
            onDeletePlace(pendingDeletePlace.id);
            if (selectedPlaceId === pendingDeletePlace.id) {
              setSelectedPlaceId(null);
            }
            setPendingDeletePlace(null);
          }}
          onCancel={() => setPendingDeletePlace(null)}
        />
      )}
    </section>
  );
};
