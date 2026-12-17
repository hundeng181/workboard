export interface NaverLatLngInstance {
  lat(): number;
  lng(): number;
}

export interface NaverMapInstance {
  setCenter(latlng: NaverLatLngInstance): void;
  panTo(latlng: NaverLatLngInstance): void;
  setZoom(level: number, effect?: boolean): void;
  getZoom(): number;
  getCenter(): NaverLatLngInstance;
  destroy?(): void;
}

export interface NaverMarkerInstance {
  setMap(map: NaverMapInstance | null): void;
  setPosition(latlng: NaverLatLngInstance): void;
  setIcon(icon: { content: string; anchor?: unknown }): void;
  setZIndex(zIndex: number): void;
}

export interface NaverMapsNamespace {
  LatLng: new (lat: number, lng: number) => NaverLatLngInstance;
  Point: new (x: number, y: number) => unknown;
  Map: new (
    container: HTMLElement,
    options: {
      center: NaverLatLngInstance;
      zoom: number;
      zoomControl?: boolean;
      mapDataControl?: boolean;
      scaleControl?: boolean;
      logoControl?: boolean;
    }
  ) => NaverMapInstance;
  Marker: new (options: {
    position: NaverLatLngInstance;
    map: NaverMapInstance;
    title?: string;
    zIndex?: number;
    icon?: {
      content: string;
      anchor?: unknown;
    };
  }) => NaverMarkerInstance;
  Event: {
    addListener(
      target: unknown,
      eventName: string,
      listener: (event: { coord: NaverLatLngInstance }) => void
    ): unknown;
    removeListener(handle: unknown): void;
  };
}

declare global {
  interface Window {
    naver?: {
      maps?: NaverMapsNamespace;
    };
    navermap_authFailure?: () => void;
  }
}

export interface ParsedNaverClientKey {
  clientId: string;
  paramName: 'ncpKeyId' | 'ncpClientId';
}

/**
 * 사용자가 Client ID만 입력했거나 <script src="...?ncpKeyId=..."> 전체 태그를 붙여넣었을 때
 * 모두 안전하게 파싱해 추출합니다. (2025/2026 신규 NCP Maps 표준 파라미터는 ncpKeyId)
 */
export function parseNaverClientKeyInput(rawInput: string): ParsedNaverClientKey {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { clientId: '', paramName: 'ncpKeyId' };
  }

  const keyIdMatch = trimmed.match(/ncpKeyId=([A-Za-z0-9_-]+)/i);
  if (keyIdMatch?.[1]) {
    return { clientId: keyIdMatch[1], paramName: 'ncpKeyId' };
  }

  const legacyMatch = trimmed.match(/ncpClientId=([A-Za-z0-9_-]+)/i);
  if (legacyMatch?.[1]) {
    return { clientId: legacyMatch[1], paramName: 'ncpClientId' };
  }

  // 순수 영문/숫자 Client ID인 경우
  const cleanId = trimmed.replace(/[^A-Za-z0-9_-]/g, '');
  return { clientId: cleanId, paramName: 'ncpKeyId' };
}

export function resolveNaverMapKey(settingsValue?: string): ParsedNaverClientKey {
  const fromSettings = parseNaverClientKeyInput(settingsValue ?? '');
  if (fromSettings.clientId) return fromSettings;

  const envRaw =
    ((import.meta.env.VITE_NAVER_MAP_CLIENT_ID as string | undefined) ?? '').trim();
  return parseNaverClientKeyInput(envRaw);
}

let activeScriptSignature = '';
let activeLoadPromise: Promise<NaverMapsNamespace> | null = null;
const authFailureSubscribers = new Set<() => void>();

export function subscribeNaverMapAuthFailure(listener: () => void): () => void {
  authFailureSubscribers.add(listener);
  return () => {
    authFailureSubscribers.delete(listener);
  };
}

export function loadNaverMapsSdk(
  parsedKey: ParsedNaverClientKey
): Promise<NaverMapsNamespace> {
  if (!parsedKey.clientId) {
    return Promise.reject(new Error('네이버 지도 Client ID가 설정되지 않았습니다.'));
  }

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('브라우저 환경에서만 지도를 불러올 수 있습니다.'));
  }

  // 전역 인증 실패 훅 등록 (Web 서비스 URL 미등록 또는 잘못된 키 감지)
  window.navermap_authFailure = () => {
    for (const cb of authFailureSubscribers) {
      cb();
    }
  };

  const signature = `${parsedKey.paramName}=${parsedKey.clientId}`;

  if (
    activeScriptSignature === signature &&
    window.naver?.maps &&
    activeLoadPromise
  ) {
    return Promise.resolve(window.naver.maps);
  }

  if (activeScriptSignature === signature && activeLoadPromise) {
    return activeLoadPromise;
  }

  // 기존 스크립트가 다른 키로 로드되어 있었다면 교체
  const prevScript = document.getElementById('naver-maps-sdk-script');
  if (prevScript) {
    prevScript.remove();
  }
  if (window.naver) {
    delete window.naver.maps;
  }

  activeScriptSignature = signature;
  activeLoadPromise = new Promise<NaverMapsNamespace>((resolve, reject) => {
    const script = document.createElement('script');
    script.id = 'naver-maps-sdk-script';
    script.type = 'text/javascript';
    script.async = true;
    script.src = `https://oapi.map.naver.com/openapi/v3/maps.js?${parsedKey.paramName}=${encodeURIComponent(
      parsedKey.clientId
    )}`;

    script.onload = () => {
      if (window.naver?.maps) {
        resolve(window.naver.maps);
      } else {
        activeLoadPromise = null;
        reject(new Error('네이버 지도 SDK 초기화에 실패했습니다.'));
      }
    };

    script.onerror = () => {
      activeLoadPromise = null;
      reject(new Error('네이버 지도 스크립트를 불러오지 못했습니다.'));
    };

    document.head.appendChild(script);
  });

  return activeLoadPromise;
}

export interface GeoSearchCandidate {
  displayName: string;
  shortLabel: string;
  lat: number;
  lng: number;
}

/**
 * 역 이름·동네·주소(예: 강남역, 성수동, 판교역, 여의도)로 지도 중심 좌표를 빠르게 찾기 위한 검색
 */
export async function searchKoreaLocation(
  query: string
): Promise<GeoSearchCandidate[]> {
  const q = query.trim();
  if (!q) return [];

  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=kr&accept-language=ko&q=${encodeURIComponent(
    q
  )}`;

  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error('위치 검색 서버 응답 오류');
  }

  const raw = (await res.json()) as Array<{
    display_name?: string;
    name?: string;
    lat?: string;
    lon?: string;
  }>;

  return raw
    .map((item) => {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const full = item.display_name || item.name || q;
      const parts = full
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const shortLabel = item.name?.trim() || parts.slice(0, 2).join(' ') || q;
      return {
        displayName: full,
        shortLabel,
        lat,
        lng,
      };
    })
    .filter((v): v is GeoSearchCandidate => v !== null);
}

export function buildNaverMapExternalUrl(place: {
  name: string;
  addressHint?: string;
  naverMapUrl?: string;
}): string {
  const custom = (place.naverMapUrl ?? '').trim();
  if (/^https?:\/\//i.test(custom)) {
    return custom;
  }
  const searchKeyword = place.addressHint?.trim()
    ? `${place.addressHint.trim()} ${place.name.trim()}`
    : place.name.trim();
  return `https://map.naver.com/p/search/${encodeURIComponent(searchKeyword)}`;
}
