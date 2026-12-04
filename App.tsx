import React, { useState, useEffect } from 'react';
import { AppView, SearchProject } from './types';
import IntakeForm from './components/IntakeForm';
import SearchDashboard from './components/ScoutDashboard';
import { analyzeAesthetic, findPhotographers } from './services/geminiService';

const App: React.FC = () => {
  const [view, setView] = useState<AppView>(AppView.Intake);
  const [currentProject, setCurrentProject] = useState<SearchProject | null>(null);
  const [userName, setUserName] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [searchHistory, setSearchHistory] = useState<SearchProject[]>([]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [view]);

  useEffect(() => {
    const saved = localStorage.getItem('phlash_projects');
    if (saved) {
      setSearchHistory(JSON.parse(saved));
    }
  }, []);

  const saveProject = (project: SearchProject) => {
    const updated = [project, ...searchHistory.filter(p => p.id !== project.id)];
    setSearchHistory(updated);
    localStorage.setItem('phlash_projects', JSON.stringify(updated));
  };

  const handleUpdateProject = (updatedProject: SearchProject) => {
    setCurrentProject(updatedProject);
    saveProject(updatedProject);
  };

  const handleStartSearch = async (data: {
    userName: string;
    location: string;
    eventType: string;
    date: string;
    budget: string;
    description: string;
    tags: string[];
    images: string[];
  }) => {
    setIsProcessing(true);
    setUserName(data.userName);
    
    try {
      const profile = await analyzeAesthetic(data.description, data.images);
      
      const newProject: SearchProject = {
        id: `project-${Date.now()}`,
        location: data.location,
        eventType: data.eventType,
        date: data.date,
        budget: data.budget,
        description: data.description,
        tags: data.tags,
        aestheticProfile: profile,
        leads: [],
        searchSources: [],
        isActive: true,
        timestamp: Date.now(),
        searchStatus: 'Identifying',
        currentAction: 'Capturing geographic context...',
        scannedCount: 0,
        matchCount: 0
      };

      setCurrentProject(newProject);
      setView(AppView.SearchDetail);
      setIsProcessing(false);

      // Simulation of atomic progress updates (The Skyscanner Pattern)
      const updateProgress = (updates: Partial<SearchProject>) => {
        setCurrentProject(prev => prev ? { ...prev, ...updates } : null);
      };

      const { leads, searchSources } = await findPhotographers(
        data.location, 
        data.eventType, 
        profile, 
        data.userName, 
        data.tags,
        data.date
      );

      // Distribute findings incrementally for UI feedback
      for (let i = 0; i < leads.length; i++) {
        await new Promise(r => setTimeout(r, 1500));
        const currentLead = leads[i];
        const statusUpdates: string[] = [
          `Visiting ${currentLead.name}'s portfolio...`,
          `Analyzing aesthetic tokens...`,
          `Mapping inquiry protocols...`
        ];

        for (const action of statusUpdates) {
          updateProgress({ 
            searchStatus: 'Vetting', 
            currentAction: action,
            scannedCount: (newProject.scannedCount || 0) + (i * 3) + Math.floor(Math.random() * 5)
          });
          await new Promise(r => setTimeout(r, 600));
        }

        // Add the lead "atomically"
        setCurrentProject(prev => {
          if (!prev) return null;
          const updatedLeads = [...prev.leads, currentLead];
          return {
            ...prev,
            leads: updatedLeads,
            matchCount: updatedLeads.length
          };
        });
      }

      updateProgress({ searchStatus: 'Synthesizing', currentAction: 'Finalizing concierge recommendations...' });
      await new Promise(r => setTimeout(r, 1000));

      // Fix stale closure by using functional update to finalize the project
      setCurrentProject(prev => {
        if (!prev) return null;
        const completedProject: SearchProject = { 
          ...prev, 
          leads, 
          searchSources, 
          isActive: false, 
          searchStatus: 'Complete' as const,
          currentAction: 'Curation ready.',
          matchCount: leads.length
        };
        saveProject(completedProject);
        return completedProject;
      });

    } catch (error) {
      console.error(error);
      alert("Encountered an error during the sourcing process. Please refine your criteria.");
      setIsProcessing(false);
      setView(AppView.Intake);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-white selection:bg-blue-500/30 overflow-x-hidden">
      <nav className="fixed top-0 left-0 right-0 z-50 py-8 px-12 flex justify-between items-center bg-transparent backdrop-blur-md md:backdrop-blur-none">
        <div 
          className="flex items-center gap-3 cursor-pointer group"
          onClick={() => setView(AppView.Intake)}
        >
          <div className="w-6 h-6 bg-[#2563eb] rounded flex items-center justify-center transition-transform group-hover:scale-110">
            <svg className="w-4 h-4 text-white" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L1 21h22L12 2zm0 3.45L20.25 19H3.75L12 5.45z"/></svg>
          </div>
          <span className="text-xl font-bold tracking-tight uppercase">Phlash!</span>
        </div>
        
        <div className="hidden md:flex items-center gap-12">
          <button className="text-[10px] font-bold uppercase tracking-[0.2em] text-gray-400 hover:text-white transition-colors">Portfolios</button>
          <button className="text-[10px] font-bold uppercase tracking-[0.2em] text-gray-400 hover:text-white transition-colors">Services</button>
          <button 
            onClick={() => setView(AppView.History)}
            className="bg-[#2563eb] px-10 py-3 rounded-full text-[10px] font-bold uppercase tracking-[0.2em] hover:bg-blue-500 transition-all shadow-[0_0_15px_rgba(37,99,235,0.3)]"
          >
            Inquiry History
          </button>
        </div>
      </nav>

      <div className="fixed top-0 left-0 w-full h-full pointer-events-none -z-10 overflow-hidden">
        <div className="absolute top-0 right-0 w-[800px] h-[800px] bg-blue-500/5 blur-[120px] rounded-full translate-x-1/2 -translate-y-1/2" />
        <div className="absolute bottom-0 left-0 w-[600px] h-[600px] bg-blue-500/5 blur-[100px] rounded-full -translate-x-1/2 translate-y-1/2" />
      </div>

      <main className="relative z-10 pt-40 pb-20">
        {view === AppView.Intake && (
          <div className="flex flex-col items-center">
            <div className="text-center mb-12 space-y-6">
              <span className="text-[10px] font-bold text-blue-500 uppercase tracking-[0.5em] block mb-2 animate-pulse">Professional Sourcing</span>
              <h1 className="text-5xl md:text-8xl font-light leading-tight">
                Capture the moment,<br />
                <span className="font-serif italic font-bold text-blue-500">curated by intelligence.</span>
              </h1>
            </div>

            <IntakeForm onStartSearch={handleStartSearch} isProcessing={isProcessing} />

            <div className="grid grid-cols-1 md:grid-cols-3 gap-20 max-w-6xl mx-auto mt-40 px-8">
              <div className="flex flex-col items-center text-center group">
                <div className="mb-6 text-gray-500 group-hover:text-blue-400 transition-colors">
                  <svg className="w-10 h-10" fill="currentColor" viewBox="0 0 24 24"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
                </div>
                <h3 className="text-xs font-bold uppercase tracking-[0.2em] mb-4">Aesthetic Matching</h3>
                <p className="text-sm text-gray-500 leading-relaxed font-light">
                  Identify photographers whose visual language aligns perfectly with your requirements.
                </p>
              </div>

              <div className="flex flex-col items-center text-center group">
                <div className="mb-6 text-gray-500 group-hover:text-blue-400 transition-colors">
                  <svg className="w-10 h-10" fill="currentColor" viewBox="0 0 24 24"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z"/></svg>
                </div>
                <h3 className="text-xs font-bold uppercase tracking-[0.2em] mb-4">Professional Vetting</h3>
                <p className="text-sm text-gray-500 leading-relaxed font-light">
                  A rigorous selection of industry professionals committed to creative excellence.
                </p>
              </div>

              <div className="flex flex-col items-center text-center group">
                <div className="mb-6 text-gray-500 group-hover:text-blue-400 transition-colors">
                  <svg className="w-10 h-10" fill="currentColor" viewBox="0 0 24 24"><path d="M11.8 2.02c-2.27-.02-4.54.01-6.8-.02-.34 0-.54.2-.54.55 0 2.25.01 4.5-.02 6.75 0 .37.21.57.57.57 2.25-.01 4.5-.01 6.75 0 .38 0 .58-.21.58-.59 0-2.25 0-4.5-.01-6.75 0-.33-.2-.51-.53-.51zm-7.3 15.5h7.3V10.2H4.5v7.32zm15-7.32h-7.3v7.32h7.3V10.2z"/></svg>
                </div>
                <h3 className="text-xs font-bold uppercase tracking-[0.2em] mb-4">Inquiry Management</h3>
                <p className="text-sm text-gray-500 leading-relaxed font-light">
                  Automated discovery and outreach managed through a refined professional dashboard.
                </p>
              </div>
            </div>
          </div>
        )}

        {view === AppView.SearchDetail && currentProject && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 px-6 md:px-12">
             <SearchDashboard project={currentProject} onUpdateProject={handleUpdateProject} userName={userName} />
          </div>
        )}

        {view === AppView.History && (
          <div className="max-w-4xl mx-auto animate-in fade-in slide-in-from-bottom-4 duration-700 px-6 md:px-12">
            <h1 className="text-4xl font-serif italic mb-8">Inquiry History</h1>
            {searchHistory.length === 0 ? (
              <div className="bg-[#111] border border-white/10 rounded-2xl p-12 text-center">
                <p className="text-gray-400 mb-6 font-light">No historical records were found.</p>
                <button onClick={() => setView(AppView.Intake)} className="text-blue-500 hover:underline transition-all hover:translate-x-1">Start a new inquiry →</button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {searchHistory.map(project => (
                  <div 
                    key={project.id}
                    onClick={() => { setCurrentProject(project); setView(AppView.SearchDetail); }}
                    className="bg-white/5 border border-white/5 p-8 rounded-[30px] hover:border-blue-500/50 cursor-pointer transition-all flex justify-between items-center group"
                  >
                    <div>
                      <h3 className="text-xl font-bold mb-1 group-hover:text-blue-400 transition-colors uppercase tracking-tight">{project.eventType} in {project.location}</h3>
                      <p className="text-xs text-gray-500 font-bold tracking-widest uppercase">
                        {new Date(project.timestamp).toLocaleDateString()} • {project.leads.length} Contacts Curated
                      </p>
                    </div>
                    <div className="text-blue-500 group-hover:translate-x-2 transition-transform">→</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="mt-40 py-20 px-12 border-t border-white/5 flex flex-col md:flex-row justify-between items-center gap-8">
        <div className="text-[10px] font-bold text-gray-600 uppercase tracking-[0.2em]">
          © 2024 Phlash! Global.
        </div>
        <div className="flex gap-12 text-[10px] font-bold text-gray-600 uppercase tracking-[0.2em]">
          <a href="#" className="hover:text-white transition-colors">LinkedIn</a>
          <a href="#" className="hover:text-white transition-colors">Terms</a>
          <a href="#" className="hover:text-white transition-colors">Privacy</a>
        </div>
      </footer>
    </div>
  );
};

export default App;