'use client';

import { useState } from 'react';
import { useResource } from '@/lib/use-resource';
import { ErrorState, Loading } from './feedback';

export function VideoPlayer({ videoId, title }: { videoId: string; title: string }) {
  const playback = useResource<{ url: string; expiresIn: number }>(
    `/videos/${encodeURIComponent(videoId)}/playback`,
  );
  const [mediaError, setMediaError] = useState(false);
  function retry() {
    setMediaError(false);
    playback.reload();
  }
  return (
    <div className="player-shell">
      {playback.loading ? (
        <Loading>Đang chuẩn bị video…</Loading>
      ) : playback.error ? (
        <ErrorState error={playback.error} retry={retry} />
      ) : mediaError ? (
        <div className="player-error">
          <p role="alert">
            Không thể phát video. Liên kết có thể đã hết hạn hoặc định dạng không được hỗ trợ.
          </p>
          <button type="button" className="button" onClick={retry}>
            Thử lại phát video
          </button>
        </div>
      ) : (
        playback.data && (
          <video
            key={playback.data.url}
            aria-label={`Video: ${title}`}
            controls
            playsInline
            preload="metadata"
            src={playback.data.url}
            onError={() => setMediaError(true)}
          >
            Trình duyệt của bạn không hỗ trợ phát video HTML5.
          </video>
        )
      )}
    </div>
  );
}
