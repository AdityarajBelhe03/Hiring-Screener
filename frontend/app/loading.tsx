import { LoaderFive } from "@/components/ui/loader"

export default function Loading() {
  return (
    <div className="min-h-screen bg-[#F7F8F9] flex flex-col items-center justify-center">
      <LoaderFive text="Loading..." />
    </div>
  )
}
