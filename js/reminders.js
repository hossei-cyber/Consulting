async function initReminders() {
    loadReminderSettings();
    await loadCenterFilter();
    await loadCenterRemindersStatus();
    loadUpcomingSessions();
}

// ============================================
// CENTER-LEVEL REMINDERS MANAGEMENT
// ============================================

/**
 * Load and display reminder status for all centers
 */
async function loadCenterRemindersStatus() {
    const { data: centers, error: centersError } = await supabaseClient
        .from('centers')
        .select('id, name')
        .order('name');

    if (centersError || !centers) {
        console.error('Error fetching centers:', centersError);
        const tbody = document.getElementById('center-reminders-list');
        if (tbody) tbody.innerHTML = '<tr><td colspan="4">Error loading centers</td></tr>';
        return;
    }

    // Get reminder settings for all centers
    const { data: reminders } = await supabaseClient
        .from('center_reminders')
        .select('center_id, reminders_enabled');

    const reminderMap = {};
    if (reminders) {
        reminders.forEach(r => {
            reminderMap[r.center_id] = r.reminders_enabled;
        });
    }

    const tbody = document.getElementById('center-reminders-list');
    if (!tbody) return;

    tbody.innerHTML = '';

    const now = new Date();
    const nextDay = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    for (const center of centers) {
        try {
            const isEnabled = reminderMap[center.id] !== false;
            
            // Get sessions for this center in next 24 hours
            const { data: scheduleLinks } = await supabaseClient
                .from('schedule_centers')
                .select('schedule_id')
                .eq('center_id', center.id);

            let upcomingCount = 0;

            if (scheduleLinks) {
                const scheduleIds = scheduleLinks.map(s => s.schedule_id);
                
                if (scheduleIds.length > 0) {
                    const { data: schedules } = await supabaseClient
                        .from('schedule')
                        .select('id, date_and_time')
                        .in('id', scheduleIds);

                    if (schedules) {
                        upcomingCount = schedules.filter(s => {
                            const sessionTime = new Date(s.date_and_time);
                            return sessionTime >= now && sessionTime <= nextDay;
                        }).length;
                    }
                }
            }

            const statusBadge = isEnabled 
                ? '<span class="badge badge-active">✓ Enabled</span>'
                : '<span class="badge">✗ Disabled</span>';

            const toggleBtn = isEnabled
                ? `<button onclick="toggleCenterReminder('${center.id}', false)" class="btn-secondary">Turn OFF</button>`
                : `<button onclick="toggleCenterReminder('${center.id}', true)" class="btn-secondary">Turn ON</button>`;

            tbody.innerHTML += `
                <tr>
                    <td><strong>${center.name}</strong></td>
                    <td>${statusBadge}</td>
                    <td>${upcomingCount} session(s)</td>
                    <td>${toggleBtn}</td>
                </tr>
            `;
        } catch (error) {
            console.error(`Error processing center ${center.id}:`, error);
        }
    }
}

/**
 * Toggle reminders for a specific center
 */
async function toggleCenterReminder(centerId, enabled) {
    try {
        const { data: existing } = await supabaseClient
            .from('center_reminders')
            .select('id')
            .eq('center_id', centerId)
            .single();

        let error;

        if (existing) {
            const result = await supabaseClient
                .from('center_reminders')
                .update({ 
                    reminders_enabled: enabled,
                    updated_at: new Date().toISOString()
                })
                .eq('center_id', centerId);
            error = result.error;
        } else {
            const result = await supabaseClient
                .from('center_reminders')
                .insert([{
                    center_id: centerId,
                    reminders_enabled: enabled
                }]);
            error = result.error;
        }

        if (error) {
            toast('Error updating reminder status: ' + error.message, 'error');
            return;
        }

        await loadCenterRemindersStatus();
        const status = enabled ? 'enabled' : 'disabled';
        toast(`✓ Reminders ${status}`, 'success');
        
    } catch (error) {
        console.error('Error toggling reminder:', error);
        toast('Error updating reminder status', 'error');
    }
}

/**
 * Toggle reminders for ALL centers
 */
async function toggleAllCenterReminders(enabled) {
    try {
        const action = enabled ? 'enable reminders for ALL centers' : 'disable reminders for ALL centers';
        if (!confirm(`Are you sure you want to ${action}?`)) return;

        const { data: centers } = await supabaseClient
            .from('centers')
            .select('id');

        if (!centers) {
            toast('Error fetching centers', 'error');
            return;
        }

        let successCount = 0;
        let errorCount = 0;

        for (const center of centers) {
            const { data: existing } = await supabaseClient
                .from('center_reminders')
                .select('id')
                .eq('center_id', center.id)
                .single();

            let result;
            
            if (existing) {
                result = await supabaseClient
                    .from('center_reminders')
                    .update({ 
                        reminders_enabled: enabled,
                        updated_at: new Date().toISOString()
                    })
                    .eq('center_id', center.id);
            } else {
                result = await supabaseClient
                    .from('center_reminders')
                    .insert([{
                        center_id: center.id,
                        reminders_enabled: enabled
                    }]);
            }

            if (result.error) {
                errorCount++;
                console.error(`Error updating center ${center.id}:`, result.error);
            } else {
                successCount++;
            }
        }

        await loadCenterRemindersStatus();
        
        const status = enabled ? 'enabled' : 'disabled';
        const msg = `✓ Reminders ${status} for ${successCount} center(s)${errorCount > 0 ? ` (${errorCount} errors)` : ''}`;
        toast(msg, errorCount > 0 ? 'warn' : 'success');
        
    } catch (error) {
        console.error('Error in toggleAllCenterReminders:', error);
        toast('Error updating reminders', 'error');
    }
}



function loadReminderSettings() {
    const enabled = localStorage.getItem('remind_enabled') !== 'false';
    const hours = localStorage.getItem('remind_hours') || '24';
    const students = localStorage.getItem('remind_students') !== 'false';
    const teachers = localStorage.getItem('remind_teachers') === 'true';

}

function saveReminderSettings() {
    const enabled = document.getElementById('remind-enabled').checked;
    const hours = document.getElementById('remind-hours').value;
    const students = document.getElementById('remind-students').checked;
    const teachers = document.getElementById('remind-teachers').checked;

    localStorage.setItem('remind_enabled', enabled);
    localStorage.setItem('remind_hours', hours);
    localStorage.setItem('remind_students', students);
    localStorage.setItem('remind_teachers', teachers);

    toast('Reminder settings saved!', 'success');
}

async function loadCenterFilter() {
    const { data: centers } = await supabaseClient
        .from('centers')
        .select('id, name')
        .order('name');

    const select = document.getElementById('reminder-center-filter');
    if (!select) return;

    select.innerHTML = '<option value="">— All Centers —</option>' +
        (centers || []).map(c => `<option value="${c.id}">${c.name}</option>`).join('');
}

async function loadUpcomingSessions() {
    const selectedCenterId = document.getElementById('reminder-center-filter')?.value;
    const now = new Date().toISOString();
    const nextDay = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(); 

    const { data: sessions, error } = await supabaseClient
        .from('schedule')
        .select(`
            id,
            lecture_topic,
            date_and_time,
            duration_min,
            courses(course_name),
            schedule_centers(center_id, centers(name))
        `)
        .gte('date_and_time', now)
        .lte('date_and_time', nextDay) 
        .order('date_and_time', { ascending: true });

    const tbody = document.getElementById('reminders-list');
    if (!tbody) return;

    if (error || !sessions || sessions.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty">No upcoming sessions in the next 24 hours.</td></tr>';  // ← Updated message
        return;
    }



    let filteredSessions = sessions;
    if (selectedCenterId) {
        filteredSessions = sessions.filter(session => 
            session.schedule_centers?.some(sc => sc.center_id === selectedCenterId)
        );
    }

    if (filteredSessions.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty">No sessions for selected center.</td></tr>';
        return;
    }


    const sessionIds = filteredSessions.map(s => s.id);
    const { data: enrollmentCounts } = await supabaseClient
        .from('schedule_centers')
        .select('schedule_id, center_id')
        .in('schedule_id', sessionIds);

    const countsMap = {};
    if (enrollmentCounts) {
        for (const row of enrollmentCounts) {
            if (!countsMap[row.schedule_id]) {
                countsMap[row.schedule_id] = [];
            }
            countsMap[row.schedule_id].push(row.center_id);
        }
    }


    const studentCounts = {};
    for (const sessionId in countsMap) {
        const centerIds = countsMap[sessionId];
        

        const relevantCenterIds = selectedCenterId 
            ? centerIds.filter(id => id === selectedCenterId)
            : centerIds;
        
        if (relevantCenterIds.length > 0) {
            const { count } = await supabaseClient
                .from('students')
                .select('*', { count: 'exact', head: true })
                .in('center_id', relevantCenterIds);
            studentCounts[sessionId] = count || 0;
        } else {
            studentCounts[sessionId] = 0;
        }
    }

    tbody.innerHTML = filteredSessions.map(session => {
        const date = new Date(session.date_and_time);
        const dateStr = date.toLocaleDateString('en-US', { 
            month: 'short', day: 'numeric', year: 'numeric' 
        });
        const timeStr = date.toLocaleTimeString('en-US', { 
            hour: '2-digit', minute: '2-digit' 
        });

        const sessionCenters = session.schedule_centers || [];
        

        const displayCenters = selectedCenterId
            ? sessionCenters.filter(sc => sc.center_id === selectedCenterId)
            : sessionCenters;
        
        const centersText = displayCenters.map(sc => sc.centers?.name).join(', ') || '—';
        const studentCount = studentCounts[session.id] || 0;


        const now = new Date();
        const hoursUntil = (date - now) / (1000 * 60 * 60);
        const reminderHours = parseInt(localStorage.getItem('remind_hours') || '24');
        const globalEnabled = localStorage.getItem('remind_enabled') !== 'false';
        const isPast = hoursUntil < 0;


        const sessionReminderKey = `remind_session_${session.id}`;
        const sessionReminderEnabled = localStorage.getItem(sessionReminderKey) !== 'false';


        let statusBadge;
        if (!globalEnabled) {
            statusBadge = '<span class="badge">Global: Off</span>';
        } else if (isPast) {
            statusBadge = '<span class="badge">Past</span>';
        } else if (!sessionReminderEnabled) {
            statusBadge = '<span class="badge">Disabled</span>';
        } else if (hoursUntil <= reminderHours) {
            statusBadge = '<span class="badge badge-active">✓ Will Send</span>';
        } else {
            statusBadge = '<span class="badge badge-warn">⏳ Scheduled</span>';
        }


        const toggleCheckbox = `
            <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
                <input type="checkbox" 
                       ${sessionReminderEnabled ? 'checked' : ''} 
                       onchange="toggleSessionReminder('${session.id}')"
                       ${isPast ? 'disabled' : ''}>
                <span>${isPast ? 'Past' : 'Send'}</span>
            </label>`;

        return `
        <tr>
            <td><strong>${session.lecture_topic}</strong></td>
            <td class="muted">${session.courses?.course_name || '—'}</td>
            <td>
                <div>${dateStr}</div>
                <div class="muted">${timeStr}</div>
            </td>
            <td class="muted">${centersText}</td>
            <td>${studentCount} students</td>
            <td>${toggleCheckbox}</td>
            <td>${statusBadge}</td>
        </tr>`;
    }).join('');
}

function toggleSessionReminder(sessionId) {
    const sessionReminderKey = `remind_session_${sessionId}`;
    const checkbox = event.target;
    
    localStorage.setItem(sessionReminderKey, checkbox.checked);
    

    loadUpcomingSessions();
    
    toast(
        checkbox.checked ? 'Reminder enabled for this session' : 'Reminder disabled for this session',
        checkbox.checked ? 'success' : 'info',
        2000
    );
}
