import React, { useState, useEffect, useRef, useMemo } from 'react';
import { SearchProject, PhotographerLead, Message, Pill } from '../types';
import { refineOutreach } from '../services/geminiService';

const getStatusColor = (status: string) => {
  switch (status) {
    case 'Discovered': return 'text-gray-400';
    case 'Contacted': return 'text-blue-400';
    case 'Available': return 'text-green-400';
    default: return 'text-white';
  }
};

const getPillStyle = (pill: Pill) => {
  const base = "px-2 py-1 rounded-md text-[8px] font-bold uppercase tracking-wider border transition-all ";
  switch (pill.type) {
    case 'confirmed': return base + "bg-green-500/5 border-green-500/20 text-green-400";
    case 'bonus': return base + "bg-blue-500/5 border-blue-500/20 text-blue-400";
    case 'absent': return base + "bg-red-500/5 border-red-500/20 text-red-400 opacity-40";
    default: return base;
  }
};

const PhotographerCard: React.FC<{ 
  lead: PhotographerLead; 
  onContact: (lead: PhotographerLead) => void;
  eventType: string;
}> = ({ lead, onContact, eventType }) => {
  return (
    <div className="group flex flex-col bg-white/5 border border-white/5 rounded-2xl p-6 hover:border-white/10 transition-all duration-500 animate-in fade-in zoom-in-95">
      <div className="flex justify-between items-start mb-4">
        <div className="flex-grow">
          <div className="flex items-center gap-2 mb-1">
            <h4 className="text-lg font-bold text-white tracking-tight leading-tight">{lead.name}</h4>
            {lead.isVerifiedActive && (
              <div className="w-1.5 h-1.5 bg-blue-500 rounded-full shadow-[0_0_8px_rgba(59,130,246,0.6)]" title="Verified Professional" />
            )}
          </div>
          <p className="text-[9px] font-bold uppercase tracking-widest text-blue-500">
            {eventType} Specialist
          </p>
        </div>
        <div className="text-right">
          <span className="text-sm font-bold text-blue-400">{Math.round((lead.matchScore || 0) * 100)}%</span>
          <p className="text-[7px] font-bold text-gray-600 uppercase tracking-widest">Match</p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 text-gray-500 text-[9px] font-medium uppercase tracking-wider mb-4">
        <svg className="w-3 h-3 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
        {lead.website.replace('https://', '').replace('www.', '').split('/')[0]}
      </div>

      <p className="text-gray-400 text-[11px] leading-relaxed mb-4 line-clamp-2 font-light italic">
        "{lead.description}"
      </p>

      {lead.hook && (
        <div className="mb-4 p-3 bg-blue-500/5 rounded-xl border border-blue-500/10">
          <p className="text-[10px] text-gray-300 font-light italic">
            <span className="text-blue-500 font-bold uppercase text-[8px] tracking-widest mr-2 not-italic">Evaluation:</span>
            {lead.hook}
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 mb-6">
        {lead.pills?.slice(0, 3).map((pill, idx) => (
          <span key={idx} className={getPillStyle(pill)}>{pill.label}</span>
        ))}
      </div>

      <div className="mt-auto space-y-2">
        <button 
          onClick={() => onContact(lead)}
          disabled={lead.status !== 'Discovered'}
          className={`w-full py-3 rounded-lg text-[9px] font-bold uppercase tracking-[0.2em] transition-all ${
            lead.status === 'Discovered' 
            ? 'bg-white text-black hover:bg-gray-200' 
            : 'bg-white/10 text-gray-500 cursor-not-allowed'
          }`}
        >
          {lead.status === 'Discovered' ? 'Contact Professional' : lead.status}
        </button>
        <a 
          href={lead.website} 
          target="_blank" 
          rel="noopener noreferrer"
          className="block w-full text-center py-2 text-[8px] font-bold text-gray-500 uppercase tracking-widest hover:text-white transition-colors"
        >
          View Portfolio ↗
        </a>
      </div>
    </div>
  );
};

const SearchDashboard: React.FC<{
  project: SearchProject;
  onUpdateProject: (project: SearchProject) => void;
  userName: string;
}> = ({ project, onUpdateProject, userName }) => {
  const [activeTab, setActiveTab] = useState<'leads' | 'inbox'>('leads');
  const [contactingLead, setContactingLead] = useState<PhotographerLead | null>(null);
  const [outreachMessage, setOutreachMessage] = useState('');
  const [specialRequests, setSpecialRequests] = useState('');
  const [missingInfoValues, setMissingInfoValues] = useState<Record<string, string>>({});
  const [isRefining, setIsRefining] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [preflightStatus, setPreflightStatus] = useState<string | null>(null);
  const [agreedToTerms, setAgreedToTerms] = useState(true);

  const [showConciergeModal, setShowConciergeModal] = useState(false);
  const [scoutingBudget, setScoutingBudget] = useState(project.budget || 'Flexible');
  const [scoutingNotes, setScoutingNotes] = useState(project.additionalNotes || '');

  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const chatEndRef = useRef<HTMLDivElement>(null);

  const activeChatLead = useMemo(() => 
    project.leads.find(l => l.id === activeChatId), 
  [activeChatId, project.leads]);

  const responseLeadsCount = useMemo(() => 
    project.leads.filter(l => l.status === 'Available').length, 
  [project.leads]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeChatId, project.leads]);

  useEffect(() => {
    if (project.isActive && project.leads.length === 0) {
      const timer = setTimeout(() => setShowConciergeModal(true), 2500);
      return () => clearTimeout(timer);
    }
  }, [project.isActive]);

  const openHandoverModal = (lead: PhotographerLead) => {
    setOutreachMessage(lead.personalizedSnippet);
    setContactingLead(lead);
    setSpecialRequests('');
    setPreflightStatus(null);
    const missing = lead.formMapping?.missingInformation || [];
    const initialValues: Record<string, string> = {};
    missing.forEach(field => initialValues[field] = '');
    setMissingInfoValues(initialValues);
  };

  const handleRefineMessage = async () => {
    if (!contactingLead) return;
    setIsRefining(true);
    try {
      const refined = await refineOutreach(
        contactingLead, 
        "Improve tone and ensure all placeholders are replaced.", 
        specialRequests,
        missingInfoValues,
        userName,
        project.location,
        project.eventType,
        project.date,
        project.budget,
        project.additionalNotes
      );
      setOutreachMessage(refined);
    } catch (e) {
      console.error(e);
    } finally {
      setIsRefining(false);
    }
  };

  const handleSendMessage = () => {
    if (!contactingLead) return;
    setIsSending(true);
    const sequence = ["Verifying requirements...", "Applying concierge tone...", "Routing inquiry..."];
    let step = 0;
    const interval = setInterval(() => {
      if (step < sequence.length) {
        setPreflightStatus(sequence[step]);
        step++;
      } else {
        clearInterval(interval);
        completeSubmission();
      }
    }, 800);

    const completeSubmission = () => {
      const newMessage: Message = { id: `msg-${Date.now()}`, sender: 'Phlash!', text: `Inquiry successfully submitted to ${contactingLead.name}.`, timestamp: Date.now() };
      const updatedLeads = project.leads.map(l => l.id === contactingLead.id ? { ...l, status: 'Contacted' as const, messages: [...(l.messages || []), newMessage] } : l);
      onUpdateProject({ ...project, leads: updatedLeads });
      setIsSending(false);
      setContactingLead(null);
      setPreflightStatus(null);
      setActiveTab('inbox');
      setActiveChatId(contactingLead.id);
    };
  };

  const saveScoutingDetails = () => {
    onUpdateProject({ ...project, budget: scoutingBudget, additionalNotes: scoutingNotes });
    setShowConciergeModal(false);
  };

  const progress = project.scannedCount ? Math.min((project.leads.length / 4) * 100, 100) : 10;

  return (
    <div className="max-w-7xl mx-auto pb-40 px-6">
      {/* Concierge Refinement Modal */}
      {showConciergeModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center px-4">
          <div className="absolute inset-0 bg-black/90 backdrop-blur-3xl animate-in fade-in duration-700" />
          <div className="relative bg-[#111827] border border-white/10 w-full max-w-2xl rounded-[40px] p-12 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-500">
            <div className="space-y-12">
              <div className="text-center">
                <span className="text-[10px] font-bold text-blue-500 uppercase tracking-[0.5em] block mb-4">Concierge Update</span>
                <h2 className="text-4xl font-serif italic text-white mb-2">Refining the Hunt.</h2>
                <p className="text-sm text-gray-500 font-light">While Phlash scouts for your {project.eventType} specialist, let's refine the outreach details.</p>
              </div>
              <div className="space-y-8">
                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest block mb-4">Preferred Budget Range</label>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {['Flexible', '$500-$1.5k', '$2k-$5k', '$5k+'].map(b => (
                      <button key={b} onClick={() => setScoutingBudget(b)} className={`py-3 rounded-2xl text-[10px] font-bold uppercase tracking-widest transition-all border ${scoutingBudget === b ? 'bg-blue-600 border-blue-500 text-white' : 'bg-white/5 border-white/10 text-gray-400 hover:border-white/20'}`}>{b}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest block mb-4">Any specific requirements?</label>
                  <textarea value={scoutingNotes} onChange={(e) => setScoutingNotes(e.target.value)} placeholder="e.g. Needs to provide same-day sneak peeks..." className="w-full bg-white/5 border border-white/10 rounded-2xl p-6 text-sm font-light text-white outline-none focus:border-blue-500/30 transition-all min-h-[120px]" />
                </div>
              </div>
              <div className="flex flex-col items-center gap-6">
                <button onClick={saveScoutingDetails} className="w-full max-w-xs bg-blue-600 text-white py-5 rounded-full font-bold text-[10px] uppercase tracking-[0.2em] shadow-2xl hover:bg-blue-500 transition-all">Confirm & Continue Scouting</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Header Area */}
      <div className="mb-12">
        <div className="flex justify-between items-end mb-6">
          <div className="max-w-2xl">
            <h1 className="text-4xl font-light text-white mb-2 tracking-tight">Curating Elite Talent</h1>
            <p className="text-gray-500 text-sm font-light leading-relaxed">
              Scanning premium {project.eventType.toLowerCase()} agencies and independent archives in {project.location}. 
              {project.isActive && <span className="ml-2 text-blue-500 animate-pulse italic">Currently identifying candidates...</span>}
            </p>
          </div>
          <div className="text-right">
            <span className="text-5xl font-bold text-white leading-none">{project.leads.length}</span>
            <p className="text-[10px] font-bold text-gray-500 uppercase tracking-[0.2em] mt-2">Matches found</p>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="relative w-full h-[1px] bg-white/10 rounded-full overflow-hidden">
          <div 
            className="absolute top-0 left-0 h-full bg-blue-500 transition-all duration-1000 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* Tabs Area - Simplified */}
      <div className="flex justify-between items-center mb-12 border-b border-white/5 pb-6">
        <div className="flex items-center gap-8">
          <button 
            onClick={() => setActiveTab('leads')} 
            className={`text-[11px] font-bold uppercase tracking-[0.2em] transition-all relative py-2 ${activeTab === 'leads' ? 'text-white' : 'text-gray-500 hover:text-white'}`}
          >
            Curated Leads
            {activeTab === 'leads' && <div className="absolute bottom-0 left-0 w-full h-px bg-blue-500" />}
          </button>
          <button 
            onClick={() => setActiveTab('inbox')} 
            className={`text-[11px] font-bold uppercase tracking-[0.2em] transition-all relative py-2 flex items-center gap-2 ${activeTab === 'inbox' ? 'text-white' : 'text-gray-500 hover:text-white'}`}
          >
            Messages
            {responseLeadsCount > 0 && <span className="w-1.5 h-1.5 bg-orange-500 rounded-full animate-pulse" />}
            {activeTab === 'inbox' && <div className="absolute bottom-0 left-0 w-full h-px bg-orange-500" />}
          </button>
        </div>
        
        <div className="flex items-center gap-2">
          <span className="text-[9px] font-bold text-gray-600 uppercase tracking-widest">Sort by Relevance</span>
          <svg className="w-3 h-3 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"/></svg>
        </div>
      </div>

      {/* Results Grid */}
      {activeTab === 'leads' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          {project.isActive && project.leads.length === 0 && (
            <><div className="animate-pulse bg-white/5 rounded-2xl h-80"/><div className="animate-pulse bg-white/5 rounded-2xl h-80"/><div className="animate-pulse bg-white/5 rounded-2xl h-80"/><div className="animate-pulse bg-white/5 rounded-2xl h-80"/></>
          )}
          {project.leads.map((lead) => (
            <PhotographerCard 
              key={lead.id} 
              lead={lead} 
              eventType={project.eventType} 
              onContact={openHandoverModal} 
            />
          ))}
          {project.isActive && project.leads.length > 0 && (
            <div className="animate-pulse bg-white/2 border border-white/5 rounded-2xl h-80 border-dashed"/>
          )}
        </div>
      ) : (
        <div className="bg-white/2 border border-white/5 rounded-[40px] flex flex-col h-[700px] overflow-hidden backdrop-blur-xl">
          <div className="flex-grow overflow-y-auto p-12 space-y-6">
            {!activeChatId ? (
              <div className="h-full flex flex-col items-center justify-center text-gray-600 text-[10px] font-bold uppercase tracking-widest text-center">
                <svg className="w-8 h-8 mb-4 opacity-20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>
                Select a professional to manage communications
              </div>
            ) : (
              <>
                <div className="flex items-center gap-4 mb-10 border-b border-white/5 pb-6">
                  <div className="w-10 h-10 rounded-full bg-blue-600/20 border border-blue-500/30 flex items-center justify-center font-bold text-blue-400 text-sm">{activeChatLead?.name[0]}</div>
                  <div>
                    <h4 className="font-bold text-lg text-white">{activeChatLead?.name}</h4>
                    <p className="text-[9px] text-blue-400 uppercase font-bold tracking-widest">Ongoing Inquiry</p>
                  </div>
                </div>
                {activeChatLead?.messages.map((msg) => (
                  <div key={msg.id} className={`flex ${msg.sender === 'User' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[80%] p-6 rounded-2xl ${msg.sender === 'User' ? 'bg-blue-600 text-white' : 'bg-white/10 text-white border border-white/10'}`}>
                      <p className="text-sm font-light leading-relaxed">{msg.text}</p>
                    </div>
                  </div>
                ))}
                <div ref={chatEndRef} />
              </>
            )}
          </div>
          {activeChatId && (
            <div className="p-8 border-t border-white/5 bg-black/20 flex gap-4">
              <input 
                type="text" 
                value={replyText} 
                onChange={(e) => setReplyText(e.target.value)} 
                className="flex-grow bg-white/5 border border-white/10 rounded-full px-6 py-4 text-sm outline-none focus:border-blue-500/50 text-white placeholder-gray-600" 
                placeholder="Type your response..." 
              />
              <button 
                onClick={() => { 
                  if(!replyText.trim()) return; 
                  const msg = { id: Date.now().toString(), sender: 'User' as const, text: replyText, timestamp: Date.now() }; 
                  onUpdateProject({...project, leads: project.leads.map(l => l.id === activeChatId ? {...l, messages: [...l.messages, msg]} : l)}); 
                  setReplyText(''); 
                }} 
                className="bg-blue-600 px-8 rounded-full font-bold text-[10px] uppercase tracking-widest text-white hover:bg-blue-500 transition-all shadow-xl shadow-blue-900/20"
              >
                Send
              </button>
            </div>
          )}
        </div>
      )}

      {/* Footer Text */}
      {!project.isActive && activeTab === 'leads' && (
        <div className="mt-24 text-center">
          <p className="text-[10px] font-bold text-gray-600 uppercase tracking-widest italic mb-10">Refining results from global creative archives</p>
          <button className="px-12 py-4 rounded-full border border-white/10 text-[10px] font-bold text-white uppercase tracking-widest hover:bg-white/5 transition-all">
            Expand Search Parameters
          </button>
        </div>
      )}

      {/* Handover Modal */}
      {contactingLead && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center px-4">
          <div className="absolute inset-0 bg-black/95 backdrop-blur-2xl" onClick={() => setContactingLead(null)} />
          <div className="relative bg-[#0d1117] border border-white/10 w-full max-w-5xl rounded-[40px] shadow-2xl overflow-hidden flex flex-col md:flex-row animate-in zoom-in-95">
            <div className="w-full md:w-80 border-b md:border-b-0 md:border-r border-white/5 p-10 bg-black/40">
              <span className="text-[9px] font-bold text-blue-500 uppercase tracking-[0.4em] block mb-8">Outreach Protocol</span>
              {Object.keys(missingInfoValues).map(field => (
                <div key={field} className="mb-4">
                  <label className="text-[8px] text-gray-500 uppercase mb-2 block">{field}</label>
                  <input type="text" value={missingInfoValues[field]} onChange={(e) => setMissingInfoValues({...missingInfoValues, [field]: e.target.value})} className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-xs outline-none text-white" />
                </div>
              ))}
              <div className="mt-8">
                <label className="text-[8px] text-gray-500 uppercase mb-2 block">Special Request</label>
                <textarea value={specialRequests} onChange={(e) => setSpecialRequests(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-xl p-4 text-xs min-h-[120px] outline-none text-white" placeholder="Specific notes for this photographer..." />
              </div>
              <button onClick={handleRefineMessage} className="w-full mt-6 py-4 rounded-xl border border-blue-500/20 text-[9px] font-bold uppercase text-blue-400 hover:bg-blue-500/5 transition-all">Regenerate Draft</button>
            </div>
            <div className="flex-grow p-12 flex flex-col">
              <div className="flex justify-between items-start mb-8">
                <div>
                  <h3 className="text-3xl font-serif italic mb-1 text-white">Proposed Outreach</h3>
                  <p className="text-[10px] text-gray-500 uppercase tracking-widest">Curated for {contactingLead.name}</p>
                </div>
                <button onClick={() => setContactingLead(null)} className="text-gray-500 hover:text-white transition-colors">✕</button>
              </div>
              <textarea value={outreachMessage} onChange={(e) => setOutreachMessage(e.target.value)} className="flex-grow bg-white/2 border border-white/5 rounded-3xl p-8 text-sm leading-relaxed font-light outline-none text-white resize-none" />
              {preflightStatus && <div className="mt-6 flex items-center gap-3 text-blue-400 text-[9px] font-bold uppercase tracking-widest"><div className="w-4 h-4 border-t-2 border-blue-500 rounded-full animate-spin" /> {preflightStatus}</div>}
              <div className="flex justify-between items-center mt-10">
                <label className="flex items-center gap-3 cursor-pointer group">
                  <input type="checkbox" checked={agreedToTerms} onChange={() => setAgreedToTerms(!agreedToTerms)} className="w-4 h-4 rounded border-white/20 bg-transparent" />
                  <span className="text-[9px] font-bold text-gray-500 uppercase tracking-widest group-hover:text-gray-300 transition-colors">I verify this communication</span>
                </label>
                <button onClick={handleSendMessage} disabled={isSending || !agreedToTerms} className="bg-blue-600 text-white px-12 py-4 rounded-full font-bold text-[10px] uppercase tracking-widest hover:bg-blue-500 transition-all shadow-xl shadow-blue-900/40 disabled:opacity-50">Send Inquiry</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SearchDashboard;