import type { CandidateResult, Job, PublicJobInfo } from '@/lib/types'

const IS_SERVER = typeof window === 'undefined'
const API_URL = IS_SERVER 
  ? (process.env.INTERNAL_API_URL || 'http://backend:8000') 
  : (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000')

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  })

  if (!res.ok) {
    const error = await res.json().catch(() => ({}))
    throw new Error(error.detail || `Request failed: ${res.status}`)
  }

  return res.json()
}

async function requestForm<T>(path: string, formData: FormData): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    body: formData,
  })

  if (!res.ok) {
    const error = await res.json().catch(() => ({}))
    throw new Error(error.detail || `Request failed: ${res.status}`)
  }

  return res.json()
}

export const api = {
  // Jobs
  listJobs: () => request<Job[]>('/jobs'),

  getJob: (jobId: string) => request<Job>(`/jobs/${jobId}`),

  createJob: (data: { title: string; raw_jd: string; department?: string; location?: string }) =>
    request<Job>('/jobs', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  screenJob: (jobId: string) =>
    request<{ status: string; job_id: string; pending_candidates?: number; message?: string }>(`/jobs/${jobId}/screen`, {
      method: 'POST',
    }),

  // Candidates
  listCandidates: (jobId: string) => request<CandidateResult[]>(`/jobs/${jobId}/candidates`),

  getCandidate: (jobId: string, candidateId: string) =>
    request<CandidateResult>(`/jobs/${jobId}/candidates/${candidateId}`),

  uploadResume: (jobId: string, file: File, githubUrl?: string) => {
    const form = new FormData()
    form.append('file', file)
    if (githubUrl) form.append('github_url', githubUrl)
    return requestForm<{ candidate_id: string; status: string }>(`/jobs/${jobId}/candidates/upload`, form)
  },

  shortlistCandidate: (jobId: string, candidateId: string) =>
    request<{ status: string }>(`/jobs/${jobId}/candidates/${candidateId}/shortlist`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'shortlisted' }),
    }),

  skipCandidate: (jobId: string, candidateId: string) =>
    request<{ status: string }>(`/jobs/${jobId}/candidates/${candidateId}/skip`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'skipped' }),
    }),

  // Apply (public)
  getJobPublic: (jobId: string) => request<PublicJobInfo>(`/apply/${jobId}`),

  submitApplication: (jobId: string, formData: FormData) =>
    requestForm<{ candidate_id: string; status: string }>(`/apply/${jobId}`, formData),
}
