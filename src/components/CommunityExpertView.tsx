import React, { useEffect, useState } from 'react';
import { Flag, MessageSquarePlus, Phone, ThumbsUp, Trash2 } from 'lucide-react';
import { KISAN_HELPLINES, POPULAR_CROPS } from '../data/agriData';
import {
  cleanText,
  FIELD_LIMITS,
  loadCommunityLikes,
  loadCommunityPosts,
  makeSafeDocId,
  saveCommunityLikes,
  saveCommunityPosts,
} from '../lib/localStore';
import { AuthUser, CommunityPostDoc, DistrictOption, GpsState, Lang } from '../types';
import { AgriMapPanel } from './AgriMapPanel';

interface Props {
  lang: Lang;
  district: DistrictOption;
  gps?: GpsState;
  onLocateGps?: () => void;
  onToggleLiveGps?: () => void;
  authUser?: AuthUser | null;
}

export const CommunityExpertView: React.FC<Props> = ({
  lang,
  district,
  gps,
  onLocateGps,
  onToggleLiveGps,
  authUser,
}) => {
  const [posts, setPosts] = useState<CommunityPostDoc[]>(() => loadCommunityPosts());
  const [authorNameInput, setAuthorNameInput] = useState('');
  const [cropTag, setCropTag] = useState('Wheat');
  const [content, setContent] = useState('');
  const [posting, setPosting] = useState(false);
  const [likedPostIds, setLikedPostIds] = useState<Record<string, boolean>>(() => loadCommunityLikes());

  useEffect(() => {
    if (authUser?.fullName && !authorNameInput) {
      setAuthorNameInput(authUser.fullName);
    }
  }, [authUser, authorNameInput]);

  const handleCreatePost = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanContent = cleanText(content, FIELD_LIMITS.postContent);
    if (cleanContent.length < 3) return;

    setPosting(true);
    const id = makeSafeDocId('post');
    const newPost: CommunityPostDoc = {
      id,
      authorId: 'local_farmer',
      authorName: cleanText(authorNameInput, FIELD_LIMITS.sellerName) || (lang === 'hi' ? 'किसान साथी' : 'Kisan Member'),
      district: cleanText(district.district, FIELD_LIMITS.district) || 'Patna',
      cropTag: cleanText(cropTag, FIELD_LIMITS.cropTag) || 'Wheat',
      content: cleanContent,
      likesCount: 0,
      reported: false,
      visibility: 'public',
    };
    const updated = [newPost, ...posts];
    setPosts(updated);
    saveCommunityPosts(updated);
    setContent('');
    setPosting(false);
  };

  const handleLikePost = (post: CommunityPostDoc) => {
    if (likedPostIds[post.id]) return;
    const updatedPosts = posts.map((p) => (p.id === post.id ? { ...p, likesCount: p.likesCount + 1 } : p));
    const updatedLikes = { ...likedPostIds, [post.id]: true };
    setPosts(updatedPosts);
    setLikedPostIds(updatedLikes);
    saveCommunityPosts(updatedPosts);
    saveCommunityLikes(updatedLikes);
  };

  const handleReportPost = (postId: string) => {
    const updatedPosts = posts.map((p) => (p.id === postId ? { ...p, reported: true } : p));
    setPosts(updatedPosts);
    saveCommunityPosts(updatedPosts);
  };

  const handleDeletePost = (postId: string) => {
    const updatedPosts = posts.filter((p) => p.id !== postId);
    setPosts(updatedPosts);
    saveCommunityPosts(updatedPosts);
  };

  return (
    <div className="space-y-6">
      {/* Toll-Free One-Tap Helplines */}
      <div className="rounded-2xl bg-white border border-[#DCE4DA] p-5 lg:p-6">
        <h2 className="text-2xl font-bold text-[#111B14]">
          {lang === 'hi' ? 'कृषि विशेषज्ञ (KVK) व किसान चौपाल' : 'Talk to an Expert & Farmer Chaupal'}
        </h2>
        <p className="text-sm text-[#4A5D50] mt-1">
          {lang === 'hi'
            ? 'एक टैप में टोल-फ्री कृषि हेल्पलाइन पर कॉल करें या नक्शे पर नज़दीकी KVK केंद्र खोजें।'
            : 'One-tap toll-free Kisan helplines, nearby KVK offices on Google Maps, and peer farmer Q&A.'}
        </p>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
          {KISAN_HELPLINES.map((h) => (
            <div key={h.number} className="rounded-xl bg-[#F5F9F4] border border-[#DCE4DA] p-4 flex flex-col justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-[#111B14]">{lang === 'hi' ? h.nameHi : h.name}</p>
                <p className="text-xs text-[#546659] mt-0.5">{h.hours}</p>
              </div>
              <a
                href={`tel:${h.number}`}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-2 rounded-xl bg-[#15663A] text-white text-sm font-mono font-semibold hover:bg-[#11522E]"
              >
                <Phone className="w-4 h-4" />
                {h.number}
              </a>
            </div>
          ))}
        </div>
      </div>

      {/* Nearby KVK Centers via Google Maps Places API (New) */}
      <AgriMapPanel
        center={{ lat: district.lat, lng: district.lng }}
        district={district.district}
        stateName={district.state}
        mode="kvk"
        lang={lang}
        userGps={gps?.position ?? null}
        gpsStatus={gps?.status}
        isWatchingGps={gps?.isWatching}
        onLocateGps={onLocateGps}
        onToggleLiveGps={onToggleLiveGps}
      />

      {/* Farmer Community Chaupal */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rounded-2xl bg-white border border-[#DCE4DA] p-6 space-y-4">
          <h3 className="text-lg font-bold text-[#111B14] flex items-center gap-2">
            <MessageSquarePlus className="w-5 h-5 text-[#15663A]" />
            {lang === 'hi' ? 'किसान चौपाल में सवाल पूछें' : 'Ask the Farmer Community'}
          </h3>
          <form onSubmit={handleCreatePost} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#546659] mb-1">
                {lang === 'hi' ? 'संबंधित फसल' : 'Crop Topic'}
              </label>
              <select
                value={cropTag}
                onChange={(e) => setCropTag(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-[#CBD6C8] bg-white text-sm"
              >
                {POPULAR_CROPS.map((c) => (
                  <option key={c.en} value={c.en}>
                    {lang === 'hi' ? `${c.hi} (${c.en})` : c.en}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#546659] mb-1">
                {lang === 'hi' ? 'अपना सवाल या अनुभव लिखें' : 'Your Question or Field Tip'}
              </label>
              <textarea
                rows={4}
                required
                minLength={3}
                maxLength={600}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={
                  lang === 'hi'
                    ? 'जैसे: मेरी गेहूँ की पत्तियाँ पीली पड़ रही हैं, जिंक की कितनी मात्रा डालूँ?'
                    : 'e.g., Seeing yellowing on 30-day wheat leaves after irrigation — what worked in your district?'
                }
                className="w-full p-3.5 rounded-xl border border-[#CBD6C8] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#35463B] mb-1">
                {lang === 'hi' ? 'आपका नाम (वैकल्पिक)' : 'Your Name (Optional)'}
              </label>
              <input
                type="text"
                maxLength={80}
                value={authorNameInput}
                onChange={(e) => setAuthorNameInput(e.target.value)}
                placeholder={lang === 'hi' ? 'जैसे: मोहन सिंह' : 'e.g., Mohan Singh'}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#CBD6C8] text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={posting}
              className="w-full min-h-[48px] rounded-xl bg-[#15663A] text-white text-sm font-semibold hover:bg-[#11522E] disabled:opacity-60"
            >
              {lang === 'hi' ? 'पोस्ट करें' : 'Post to Chaupal'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 space-y-4">
          {posts.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#DCE4DA] p-8 text-center text-sm text-[#546659]">
              {lang === 'hi'
                ? 'किसान चौपाल में अभी कोई पोस्ट नहीं है। पहला सवाल या अनुभव साझा करें।'
                : 'No community posts yet. Start the conversation by sharing a field question or harvest tip.'}
            </div>
          ) : (
            posts.map((post) => {
              const canDelete = true;
              return (
                <div key={post.id} className="rounded-2xl bg-white border border-[#DCE4DA] p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-[#111B14]">{post.authorName}</p>
                      <p className="text-xs text-[#546659] mt-0.5">
                        {post.district} · {post.cropTag}
                        {post.reported && (
                          <span className="ml-2 font-semibold text-[#B45309]">
                            · {lang === 'hi' ? 'समीक्षा हेतु रिपोर्ट किया गया' : 'Flagged for review'}
                          </span>
                        )}
                      </p>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeletePost(post.id)}
                        aria-label="Delete post"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#6B7D70] hover:text-[#B91C1C] hover:bg-[#FEF2F2]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <p className="text-sm text-[#1F2D23] leading-relaxed whitespace-pre-line">{post.content}</p>
                  <div className="flex items-center gap-3 pt-2 border-t border-[#ECF1EB]">
                    <button
                      type="button"
                      onClick={() => handleLikePost(post)}
                      disabled={likedPostIds[post.id]}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F4F8F3] text-xs font-semibold text-[#15663A] hover:bg-[#E4EFE4] disabled:opacity-70"
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      <span className="font-mono tabular-nums">{post.likesCount}</span>
                      <span>{lang === 'hi' ? 'उपयोगी' : 'Helpful'}</span>
                    </button>
                    {!post.reported && (
                      <button
                        type="button"
                        onClick={() => handleReportPost(post.id)}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl text-xs font-medium text-[#546659] hover:text-[#B45309] hover:bg-[#FFFBEB]"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        {lang === 'hi' ? 'रिपोर्ट' : 'Report'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
