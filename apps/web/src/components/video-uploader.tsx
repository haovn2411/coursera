'use client';

import { useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import type { UploadIntent, Video } from '@/lib/types';

type Phase = 'idle' | 'intent' | 'uploading' | 'verifying' | 'failed' | 'success';
type Attempt = UploadIntent & { expiresAt: number; storageDone: boolean };

export function VideoUploader({
  courseId,
  onUploaded,
}: {
  courseId: string;
  onUploaded: (video: Video) => void;
}) {
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [verificationFailed, setVerificationFailed] = useState(false);
  const [hasReservation, setHasReservation] = useState(false);
  const busy = useRef(false);
  const attempt = useRef<Attempt | null>(null);
  const xhr = useRef<XMLHttpRequest | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      xhr.current?.abort();
    };
  }, []);
  const pending = phase === 'intent' || phase === 'uploading' || phase === 'verifying';
  const locked = pending || (phase === 'failed' && hasReservation);

  function storageUpload(intent: UploadIntent, video: File): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      xhr.current = request;
      request.open('POST', intent.upload.url);
      request.timeout = 30 * 60 * 1000;
      // Do not set Content-Type or send application cookies to S3. Browser adds the multipart boundary.
      request.upload.onprogress = (event) => {
        if (mounted.current && event.lengthComputable)
          setProgress(Math.round((event.loaded / event.total) * 100));
      };
      request.onload = () =>
        request.status >= 200 && request.status < 300
          ? resolve()
          : reject(new Error(`Tải lên thất bại (S3 ${request.status}). Vui lòng thử lại.`));
      request.onerror = () =>
        reject(new Error('Tải lên thất bại do mất kết nối. Vui lòng thử lại.'));
      request.ontimeout = () =>
        reject(new Error('Tải lên thất bại vì quá thời gian chờ. Vui lòng thử lại.'));
      request.onabort = () => reject(new Error('Đã dừng tải lên. Video chưa được xác minh.'));
      const form = new FormData();
      Object.entries(intent.upload.fields).forEach(([key, value]) => form.append(key, value));
      form.append('file', video); // S3 expects file to be the final field.
      request.send(form);
    });
  }

  async function upload(event?: React.FormEvent) {
    event?.preventDefault();
    if (busy.current) return;
    setError('');
    if (!title.trim() || title.trim().length > 200) {
      setError('Tên bài học cần từ 1 đến 200 ký tự.');
      return;
    }
    if (!file || !['video/mp4', 'video/webm'].includes(file.type)) {
      setError('Vui lòng chọn video MP4 hoặc WebM.');
      return;
    }
    if (file.size === 0 || file.size > 1073741824) {
      setError('Tệp cần có dữ liệu và không vượt quá 1 GiB.');
      return;
    }
    busy.current = true;
    try {
      let current = attempt.current;
      // Explicit retry renews an expired policy, first releasing its PENDING reservation.
      if (current && !current.storageDone && Date.now() >= current.expiresAt) {
        await api(`/videos/${current.videoId}`, { method: 'DELETE' });
        current = null;
        attempt.current = null;
        setHasReservation(false);
      }
      if (!current) {
        setPhase('intent');
        const intent = await api<UploadIntent>(`/courses/${courseId}/videos/upload-intent`, {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim(),
            contentType: file.type,
            sizeBytes: file.size,
          }),
        });
        current = {
          ...intent,
          expiresAt: Date.now() + intent.upload.expiresIn * 1000,
          storageDone: false,
        };
        attempt.current = current;
        setHasReservation(true);
      }
      if (!mounted.current) return;
      if (!current.storageDone) {
        setVerificationFailed(false);
        setProgress(0);
        setPhase('uploading');
        await storageUpload(current, file);
        current.storageDone = true;
      }
      if (!mounted.current) return;
      setPhase('verifying');
      const video = await api<Video>(`/videos/${current.videoId}/complete`, { method: 'POST' });
      if (video.status !== 'READY')
        throw new Error('Máy chủ chưa xác nhận video sẵn sàng. Hãy thử lại xác minh.');
      if (!mounted.current) return;
      setPhase('success');
      attempt.current = null;
      setHasReservation(false);
      onUploaded(video);
    } catch (cause) {
      if (!mounted.current) return;
      setVerificationFailed(!!attempt.current?.storageDone);
      setError(
        cause instanceof Error && !(cause.name === 'ApiError')
          ? cause.message
          : errorMessage(cause),
      );
      setPhase('failed');
    } finally {
      busy.current = false;
    }
  }

  function changed() {
    if (phase === 'success') {
      setPhase('idle');
      setProgress(0);
    }
    setError('');
  }
  return (
    <section className="uploader panel" aria-labelledby="upload-heading">
      <h2 id="upload-heading">Thêm bài học video</h2>
      <p className="muted">
        MP4 hoặc WebM, tối đa 1 GiB mỗi video. Giữ trang này mở đến khi xác minh hoàn tất.
      </p>
      <form onSubmit={upload} noValidate className="form-stack">
        <div>
          <label htmlFor="video-title">Tên bài học</label>
          <input
            id="video-title"
            value={title}
            maxLength={200}
            onChange={(event) => {
              setTitle(event.target.value);
              changed();
            }}
            disabled={locked}
            required
          />
        </div>
        <div className="file-field">
          <label htmlFor="video-file">Tệp video</label>
          <input
            id="video-file"
            type="file"
            accept="video/mp4,video/webm"
            onChange={(event) => {
              setFile(event.target.files?.[0] || null);
              changed();
            }}
            disabled={locked}
            required
          />
          <small className="muted">
            Không hỗ trợ tiếp tục tải sau khi đóng trang. Video đang chờ không được công khai.
          </small>
        </div>
        {phase === 'uploading' && (
          <div>
            <label htmlFor="upload-progress">Đang tải lên · {progress}%</label>
            <progress id="upload-progress" max={100} value={progress} />
          </div>
        )}
        {phase === 'intent' && <p role="status">Đang chuẩn bị tải lên…</p>}
        {phase === 'verifying' && <p role="status">Đang xác minh video trên máy chủ…</p>}
        {phase === 'success' && (
          <p role="status" className="success-text">
            Video đã sẵn sàng. Bạn có thể thêm bài học tiếp theo.
          </p>
        )}
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
        {phase === 'failed' ? (
          <button className="button" type="button" onClick={() => void upload()}>
            {verificationFailed ? 'Thử lại xác minh' : 'Thử lại tải lên'}
          </button>
        ) : (
          <button className="button" type="submit" disabled={pending || phase === 'success'}>
            {pending ? 'Đang xử lý…' : 'Tải video lên'}
          </button>
        )}
      </form>
    </section>
  );
}
