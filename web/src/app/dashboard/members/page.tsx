'use client';

import { useState, useEffect } from 'react';
import { useAuth, DEMO_USERS } from '@/lib/auth';
import { graphqlQuery } from '@/lib/graphql';
import { GET_ORG_MEMBERS, UPDATE_ORG_MEMBER_ROLE, DELETE_ORG_MEMBER } from '@/lib/queries';

export default function MembersPage() {
  const { currentOrg, currentRole, user } = useAuth();
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const isOwner = currentRole === 'owner';

  useEffect(() => {
    if (!currentOrg) return;
    const fetchMembers = async () => {
      setLoading(true);
      try {
        const data = await graphqlQuery(GET_ORG_MEMBERS, { orgId: currentOrg.id });
        setMembers(data.org_members || []);
      } catch (err) {
        console.error('Failed to fetch members:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchMembers();
  }, [currentOrg]);

  const handleRoleChange = async (memberId: string, newRole: string) => {
    try {
      await graphqlQuery(UPDATE_ORG_MEMBER_ROLE, { id: memberId, role: newRole });
      setMembers(prev => prev.map(m => m.id === memberId ? { ...m, role: newRole } : m));
    } catch (err: any) {
      alert('Failed to update role: ' + err.message);
    }
  };

  const handleRemove = async (memberId: string) => {
    if (!confirm('Remove this member from the organization?')) return;
    try {
      await graphqlQuery(DELETE_ORG_MEMBER, { id: memberId });
      setMembers(prev => prev.filter(m => m.id !== memberId));
    } catch (err: any) {
      alert('Failed to remove member: ' + err.message);
    }
  };

  const getUserDisplay = (userId: string) => {
    const demoUser = Object.values(DEMO_USERS).find(u => u.id === userId);
    return demoUser
      ? { name: demoUser.displayName, email: demoUser.email }
      : { name: userId.substring(0, 8) + '...', email: 'Unknown' };
  };

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'owner': return 'badge-blue';
      case 'editor': return 'badge-violet';
      case 'viewer': return 'badge-gray';
      default: return 'badge-gray';
    }
  };

  return (
    <>
      <header className="page-header">
        <div className="page-header-content">
          <div>
            <h1 className="page-title">Members</h1>
            <p className="page-subtitle">
              {currentOrg?.name} — {members.length} member{members.length !== 1 ? 's' : ''}
            </p>
          </div>
        </div>
      </header>

      <div className="page-body">
        {!isOwner && (
          <div style={{
            padding: '12px 16px',
            background: 'var(--bg-glass)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border-primary)',
            fontSize: '0.85rem',
            color: 'var(--text-secondary)',
            marginBottom: '24px',
          }}>
            ℹ️ Only organization owners can manage members and roles.
          </div>
        )}

        {loading ? (
          <div className="loading-overlay">
            <div className="spinner"></div>
          </div>
        ) : (
          <div className="card">
            <table className="data-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Joined</th>
                  {isOwner && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {members.map(member => {
                  const userDisplay = getUserDisplay(member.user_id);
                  const isSelf = member.user_id === user?.id;
                  return (
                    <tr key={member.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div className="org-avatar" style={{
                            background: `${member.role === 'owner' ? 'var(--accent-blue-dim)' : member.role === 'editor' ? 'rgba(139, 92, 246, 0.15)' : 'var(--bg-glass)'}`,
                            color: `${member.role === 'owner' ? 'var(--accent-blue-light)' : member.role === 'editor' ? 'var(--accent-violet)' : 'var(--text-secondary)'}`,
                          }}>
                            {userDisplay.name[0]}
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                              {userDisplay.name}
                              {isSelf && <span style={{ color: 'var(--text-muted)', fontWeight: 400, fontSize: '0.75rem', marginLeft: '6px' }}>(you)</span>}
                            </div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>{userDisplay.email}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        {isOwner && !isSelf ? (
                          <select
                            className="form-select"
                            value={member.role}
                            onChange={e => handleRoleChange(member.id, e.target.value)}
                            style={{ width: 'auto', padding: '4px 28px 4px 10px', fontSize: '0.8rem' }}
                          >
                            <option value="owner">Owner</option>
                            <option value="editor">Editor</option>
                            <option value="viewer">Viewer</option>
                          </select>
                        ) : (
                          <span className={`badge ${getRoleBadge(member.role)}`}>
                            {member.role}
                          </span>
                        )}
                      </td>
                      <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        {new Date(member.created_at).toLocaleDateString()}
                      </td>
                      {isOwner && (
                        <td>
                          {!isSelf && (
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={() => handleRemove(member.id)}
                            >
                              Remove
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
