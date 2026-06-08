// Center Overview Module

async function initOverview() {
    await loadOverviewCenterDropdown();
}

async function loadOverviewCenterDropdown() {
    const { data: centers } = await supabaseClient
        .from('centers')
        .select('id, name')
        .order('name');

    const select = document.getElementById('overview-center-select');
    select.innerHTML = '<option value="">— Select a center —</option>' +
        (centers || []).map(c => `<option value="${c.id}">${c.name}</option>`).join('');
}

async function loadCenterOverview() {
    const centerId = document.getElementById('overview-center-select').value;
    
    if (!centerId) {
        clearOverviewData();
        return;
    }

    // Load all data in parallel
    await Promise.all([
        loadOverviewMetrics(centerId),
        loadOverviewCourses(centerId),
        loadOverviewReports(centerId),
        loadOverviewProgress(centerId),
        loadOverviewAttendance(centerId)
    ]);
}

function clearOverviewData() {
    document.getElementById('overview-student-count').textContent = '0';
    document.getElementById('overview-course-count').textContent = '0';
    document.getElementById('overview-attendance-rate').textContent = '0%';
    document.getElementById('overview-completion-rate').textContent = '0%';
    document.getElementById('overview-courses-list').innerHTML = '<tr><td colspan="3" class="empty">Select a center.</td></tr>';
    document.getElementById('overview-reports-list').innerHTML = '<tr><td colspan="7" class="empty">Select a center.</td></tr>';
    document.getElementById('overview-progress-list').innerHTML = '<tr><td colspan="5" class="empty">Select a center.</td></tr>';
    document.getElementById('overview-attendance-list').innerHTML = '<tr><td colspan="6" class="empty">Select a center.</td></tr>';
}

async function loadOverviewMetrics(centerId) {
    // Get total students in center
    const { count: studentCount } = await supabaseClient
        .from('students')
        .select('*', { count: 'exact', head: true })
        .eq('center_id', centerId);

    // Get courses for center
    const { data: centerStudents } = await supabaseClient
        .from('students')
        .select('id')
        .eq('center_id', centerId);

    const studentIds = centerStudents?.map(s => s.id) || [];

    const { data: enrollments } = await supabaseClient
        .from('student_enrollments')
        .select('course_id')
        .in('student_id', studentIds);

    const uniqueCourses = new Set((enrollments || []).map(e => e.course_id));

    // Get attendance statistics (from last 30 days)
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    const { data: attendance } = await supabaseClient
        .from('attendance')
        .select('status')
        .in('student_id', studentIds)
     //   .gte('recorded_at', thirtyDaysAgo);

    // Calculate attendance rate
    let attendanceRate = 0;
    if (attendance && attendance.length > 0) {
        const presentCount = attendance.filter(a => a.status === 'Present').length;
        attendanceRate = Math.round((presentCount / attendance.length) * 100);
    }

    // Get moodle progress
    const { data: progressData } = await supabaseClient
        .from('moodle_progress')
        .select('completion_percent')
        .in('student_id', studentIds);

    let completionRate = 0;
    if (progressData && progressData.length > 0) {
        const avgCompletion = progressData.reduce((sum, p) => sum + (p.completion_percent || 0), 0) / progressData.length;
        completionRate = Math.round(avgCompletion);
    }

    document.getElementById('overview-student-count').textContent = studentCount || 0;
    document.getElementById('overview-course-count').textContent = uniqueCourses.size;
    document.getElementById('overview-attendance-rate').textContent = attendanceRate + '%';
    document.getElementById('overview-completion-rate').textContent = completionRate + '%';
}

async function loadOverviewCourses(centerId) {
    // Get students in center
    const { data: centerStudents } = await supabaseClient
        .from('students')
        .select('id')
        .eq('center_id', centerId);

    if (!centerStudents || centerStudents.length === 0) {
        document.getElementById('overview-courses-list').innerHTML = '<tr><td colspan="3" class="empty">No students in this center.</td></tr>';
        return;
    }

    const studentIds = centerStudents.map(s => s.id);

    // Get courses with enrollment count
    const { data: enrollments } = await supabaseClient
        .from('student_enrollments')
        .select('course_id, courses(id, course_name)')
        .in('student_id', studentIds);

    if (!enrollments || enrollments.length === 0) {
        document.getElementById('overview-courses-list').innerHTML = '<tr><td colspan="3" class="empty">No courses enrolled.</td></tr>';
        return;
    }

    // Group by course
    const courseMap = {};
    enrollments.forEach(e => {
        const courseId = e.course_id;
        const courseName = e.courses?.course_name || 'Unknown';
        if (!courseMap[courseId]) {
            courseMap[courseId] = { name: courseName, count: 0 };
        }
        courseMap[courseId].count++;
    });

    const html = Object.entries(courseMap).map(([courseId, courseData]) => `
        <tr>
            <td><strong>${courseData.name}</strong></td>
            <td>${courseData.count}</td>
            <td><span class="badge badge-active">Active</span></td>
        </tr>
    `).join('');

    document.getElementById('overview-courses-list').innerHTML = html || '<tr><td colspan="3" class="empty">No courses found.</td></tr>';
}

async function loadOverviewReports(centerId) {
    // Get recent session reports from last 7 days
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const { data: reports } = await supabaseClient
        .from('session_reports')
        .select(`
            id,
            outcome,
            center_condition,
            issues,
            attendees_count,
            submitted_at,
            schedule(
                lecture_topic,
                date_and_time,
                courses(course_name)
            )
        `)
        .eq('center_id', centerId)
        .gte('submitted_at', sevenDaysAgo)
        .order('submitted_at', { ascending: false });

    if (!reports || reports.length === 0) {
        document.getElementById('overview-reports-list').innerHTML = '<tr><td colspan="7" class="empty">No reports in the last 7 days.</td></tr>';
        return;
    }

    const html = reports.map(report => {
        const date = new Date(report.schedule?.date_and_time);
        const dateStr = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

        return `
            <tr>
                <td><strong>${report.schedule?.lecture_topic || '—'}</strong></td>
                <td class="muted">${report.schedule?.courses?.course_name || '—'}</td>
                <td>${dateStr}</td>
                <td>${report.outcome || '—'}</td>
                <td>${report.center_condition || '—'}</td>
                <td class="muted">${report.issues || '—'}</td>
                <td>${report.attendees_count || 0}</td>
            </tr>
        `;
    }).join('');

    document.getElementById('overview-reports-list').innerHTML = html;
}

async function loadOverviewProgress(centerId) {
    // Get students in center
    const { data: centerStudents } = await supabaseClient
        .from('students')
        .select('id, full_name')
        .eq('center_id', centerId);

    if (!centerStudents || centerStudents.length === 0) {
        document.getElementById('overview-progress-list').innerHTML = '<tr><td colspan="5" class="empty">No students in this center.</td></tr>';
        return;
    }

    const studentIds = centerStudents.map(s => s.id);

    // Get progress data - note: moodle_progress has composite key (student_id, course_id)
    const { data: progressData } = await supabaseClient
        .from('moodle_progress')
        .select('student_id, completion_percent, last_activity, modules_completed, modules_total')
        .in('student_id', studentIds);

    // Get the latest progress per student (in case multiple courses)
    const progressMap = {};
    if (progressData) {
        progressData.forEach(p => {
            if (!progressMap[p.student_id]) {
                progressMap[p.student_id] = p;
            } else {
                // Use highest completion percentage
                if (p.completion_percent > (progressMap[p.student_id].completion_percent || 0)) {
                    progressMap[p.student_id] = p;
                }
            }
        });
    }

    // Get course enrollments
    const { data: enrollments } = await supabaseClient
        .from('student_enrollments')
        .select('student_id, courses(course_name)')
        .in('student_id', studentIds);

    const coursesMap = {};
    if (enrollments) {
        enrollments.forEach(e => {
            if (!coursesMap[e.student_id]) {
                coursesMap[e.student_id] = [];
            }
            coursesMap[e.student_id].push(e.courses.course_name);
        });
    }

    const html = centerStudents.map(student => {
        const progress = progressMap[student.id] || {};
        const courses = coursesMap[student.id] || [];
        const completion = progress.completion_percent || 0;
        const lastActivity = progress.last_activity ? 
            new Date(progress.last_activity).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 
            '—';

        let statusBadge = 'On Track';
        if (completion < 50) {
            statusBadge = '<span class="badge badge-error">At Risk</span>';
        } else if (completion < 80) {
            statusBadge = '<span class="badge badge-warn">Needs Attention</span>';
        } else {
            statusBadge = '<span class="badge badge-active">On Track</span>';
        }

        return `
            <tr>
                <td><strong>${student.full_name}</strong></td>
                <td class="muted">${courses.length > 0 ? courses.join(', ') : '—'}</td>
                <td>${completion}%</td>
                <td class="muted">${lastActivity}</td>
                <td>${statusBadge}</td>
            </tr>
        `;
    }).join('');

    document.getElementById('overview-progress-list').innerHTML = html || '<tr><td colspan="5" class="empty">No progress data.</td></tr>';
}

async function loadOverviewAttendance(centerId) {
    // Get sessions for this center in last 30 days
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    const { data: centerSessions } = await supabaseClient
        .from('schedule_centers')
        .select('schedule_id')
        .eq('center_id', centerId);

    if (!centerSessions || centerSessions.length === 0) {
        document.getElementById('overview-attendance-list').innerHTML = '<tr><td colspan="6" class="empty">No sessions in this center.</td></tr>';
        return;
    }

    const scheduleIds = centerSessions.map(s => s.schedule_id);

    // Get attendance records
    const { data: attendance } = await supabaseClient
        .from('attendance')
        .select(`
            status,
            schedule_id,
            schedule(
                lecture_topic,
                date_and_time,
                courses(course_name)
            )
        `)
        .in('schedule_id', scheduleIds)
      //  .gte('recorded_at', thirtyDaysAgo);

    if (!attendance || attendance.length === 0) {
        document.getElementById('overview-attendance-list').innerHTML = '<tr><td colspan="6" class="empty">No attendance records in the last 30 days.</td></tr>';
        return;
    }

    // Group by session
    const sessionMap = {};
    attendance.forEach(a => {
        const sessionId = a.schedule_id;
        if (!sessionMap[sessionId]) {
            sessionMap[sessionId] = {
                topic: a.schedule?.lecture_topic,
                course: a.schedule?.courses?.course_name,
                present: 0,
                absent: 0,
                excused: 0,
                total: 0
            };
        }

        sessionMap[sessionId].total++;
        if (a.status === 'Present') {
            sessionMap[sessionId].present++;
        } else if (a.status === 'Absent') {
            sessionMap[sessionId].absent++;
        } else if (a.status === 'Excused') {
            sessionMap[sessionId].excused++;
        }
    });

    const html = Object.values(sessionMap).map(session => {
        const rate = session.total > 0 ? Math.round((session.present / session.total) * 100) : 0;

        return `
            <tr>
                <td><strong>${session.course || '—'}</strong></td>
                <td>${session.total}</td>
                <td>${session.present}</td>
                <td>${session.absent}</td>
                <td>${session.excused}</td>
                <td>
                    <strong>${rate}%</strong>
                    <div class="muted" style="font-size: 12px;">${session.present}/${session.total}</div>
                </td>
            </tr>
        `;
    }).join('');

    document.getElementById('overview-attendance-list').innerHTML = html || '<tr><td colspan="6" class="empty">No attendance data.</td></tr>';
}
