declare module 'aladin-lite' {
  export interface AladinOptions {
    survey?: string;
    fov?: number;
    target?: string;
    projection?: string;
    cooFrame?: 'equatorial' | 'galactic' | 'ICRSd';
    showReticle?: boolean;
    showZoomControl?: boolean;
    showFullscreenControl?: boolean;
    showLayersControl?: boolean;
    showGotoControl?: boolean;
    showShareControl?: boolean;
    showCatalogControl?: boolean;
    showFrame?: boolean;
    showCooGrid?: boolean;
    showCooGridControl?: boolean;
    showSimbadPointerControl?: boolean;
    showContextMenu?: boolean;
    showSettingsControl?: boolean;
    showProjectionControl?: boolean;
    reticleColor?: string;
    reticleSize?: number;
  }

  export interface GraphicOverlay {
    add: (shape: unknown) => void;
    removeAll: () => void;
    show: () => void;
    hide: () => void;
  }

  export interface AladinInstance {
    aladinDiv?: HTMLElement;
    setImageSurvey: (hips: string) => void;
    setOverlayImageLayer?: (
      hips: string,
      layerName?: string
    ) => { setAlpha?: (alpha: number) => void; setOpacity?: (opacity: number) => void } | null;
    getOverlayImageLayer?: (
      layerName?: string
    ) => { setAlpha?: (alpha: number) => void; setOpacity?: (opacity: number) => void } | null;
    removeImageLayer?: (layerName: string) => void;
    gotoRaDec: (ra: number, dec: number) => void;
    gotoObject: (name: string, callbacks?: { success?: (raDec: [number, number]) => void; error?: () => void }) => void;
    setFov: (fovDeg: number) => void;
    getFov: () => [number, number];
    getRaDec: () => [number, number];
    setRotation: (rotationDeg: number) => void;
    setFrame: (frame: string) => void;
    setProjection?: (proj: string) => void;
    showCooGrid: () => void;
    hideCooGrid: () => void;
    setCooGrid: (options: { enabled?: boolean; showLabels?: boolean; color?: string; opacity?: number }) => void;
    addOverlay: (overlay: GraphicOverlay) => void;
    removeLayers: () => void;
    on: (event: string, cb: (data?: unknown) => void) => void;
    destroy?: () => void;
  }

  const A: {
    init: Promise<void>;
    aladin: (selector: string | HTMLElement, options?: AladinOptions) => AladinInstance;
    graphicOverlay: (options?: {
      color?: string;
      lineWidth?: number;
      name?: string;
      isShowing?: boolean;
    }) => GraphicOverlay;
    polyline: (raDecArray: [number, number][], options?: { color?: string; lineWidth?: number; lineDash?: number[] }) => unknown;
    polygon: (raDecArray: [number, number][], options?: { color?: string; lineWidth?: number; fillColor?: string; opacity?: number }) => unknown;
    circle: (ra: number, dec: number, radiusDeg: number, options?: { color?: string; lineWidth?: number }) => unknown;
  };

  export default A;
}
