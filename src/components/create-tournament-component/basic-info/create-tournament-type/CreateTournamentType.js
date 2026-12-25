'use client';

import InfoTip from '@/components/info-tip/InfoTip';
import { useState, useEffect, useCallback } from 'react';
import { useSession } from "next-auth/react";
import { FaAsterisk } from "react-icons/fa6";
import axios from "axios";
import { PLAY_TYPES, PLAY_TYPE_HINTS } from '@/lib/tournamentChoices';
import createTournamentStyles from '@/styles/create-tournament/create-tournament.module.css';
import styles from './create-tournament-type.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { formatDate } from '@/lib/datetime';
import { fuzzyMatches } from '@/lib/fuzzy';
// Whoever may run an event may hang a tournament on it. The server asks the
// same question again when the tournament is published.
const MAY_LINK = new Set(['owner', 'manager', 'org']);

const CreateTournamentType = ({
  formData = {},
  updateFormData
}) => {
  const tt = useT();
  const [selectedOption, setSelectedOption] = useState(formData?.tournament_type || null);
  const [isLinkedToEvent, setIsLinkedToEvent] = useState(Boolean(formData?.event));
  const [hideLocation, setHideLocation] = useState(
    formData?.hide_location === true || formData?.hide_location === 'true');
  const [eventSearchTerm, setEventSearchTerm] = useState('');
  const [availableEvents, setAvailableEvents] = useState([]);
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);
  const [filteredEvents, setFilteredEvents] = useState([]);
  const {
    data: session
  } = useSession();
  const baseUrl = process.env.NEXT_PUBLIC_API_URL;

  // Helper function to get absolute URLs
  const getAbsoluteUrl = useCallback((url, type = "default") => {
    if (!url) {
      if (type === "banner") {
        return `${process.env.NEXT_PUBLIC_API_URL}/media/default-banner.jpg`;
      }
      return `${process.env.NEXT_PUBLIC_API_URL}/media/default-profile.jpg`;
    }
    if (url.startsWith("http")) {
      return url;
    }
    return `${baseUrl}${url.startsWith("/") ? "" : "/"}${url}`;
  }, [baseUrl]);

  // Process event images to use absolute URLs
  const processEventImages = useCallback(events => {
    return events.map(event => ({
      ...event,
      banner_image: getAbsoluteUrl(event.banner),
      organizer_logo: getAbsoluteUrl(event.logo)
    }));
  }, [getAbsoluteUrl]);

  // Fetch events from backend
  const fetchEvents = useCallback(async () => {
    if (!session || !session.user?.sessionToken) {
      return;
    }
    setIsLoadingEvents(true);
    const sessionToken = session.user.sessionToken;
    try {
      const response = await axios.get(`${process.env.NEXT_PUBLIC_API_URL}/event/my-events/`, {
        headers: {
          Authorization: `Bearer ${sessionToken}`,
          "Content-Type": "application/json"
        }
      });

      const allEvents = (response.data.data.results || []).filter(event => MAY_LINK.has(event.role));

      // Process the events to include absolute URLs
      const processedEvents = processEventImages(allEvents);

      const unique = processedEvents
        .filter(event => event.slug && event.name)
        .map(event => ({
          id: event.slug,
          name: event.name,
          date: event.start_date,
          location: event.location,
        }));

      setAvailableEvents(unique);
    } catch (error) {
      // Fallback to empty array if fetch fails
      setAvailableEvents([]);
    } finally {
      setIsLoadingEvents(false);
    }
  }, [session, processEventImages]);

  // Fetch events when component mounts and session is available
  useEffect(() => {
    if (session && session.user?.sessionToken) {
      fetchEvents();
    }
  }, [session, fetchEvents]);

  // Filter events based on search term
  useEffect(() => {
    if (!eventSearchTerm.trim()) {
      setFilteredEvents([]);
      return;
    }
    const filtered = availableEvents.filter(event => fuzzyMatches(eventSearchTerm, event.name));
    setFilteredEvents(filtered);
  }, [eventSearchTerm, availableEvents]);
  const handleOptionClick = option => {
    setSelectedOption(option);
    updateFormData('tournament_type', option);
  };
  const handleHideLocationChange = event => {
    setHideLocation(event.target.checked);
    updateFormData('hide_location', event.target.checked);
  };
  const handleEventLinkChange = value => {
    setIsLinkedToEvent(value === 'yes');
    if (value !== 'yes') {
      setEventSearchTerm('');
      updateFormData('event', '');
      updateFormData('linked_event_name', '');
    }
  };
  const handleEventSearchChange = e => {
    setEventSearchTerm(e.target.value);
    if (formData.event) {
      updateFormData('event', '');
      updateFormData('linked_event_name', '');
    }
  };
  const handleEventSelect = eventId => {
    if (!eventId) return;
    updateFormData('event', eventId);
    const selectedEvent = availableEvents.find(event => event.id === eventId);
    updateFormData('linked_event_name', selectedEvent?.name || '');
    setEventSearchTerm(selectedEvent?.name || '');
  };
  // The chosen event's name, shown again when the step is opened again.
  useEffect(() => {
    const chosen = availableEvents.find(event => event.id === formData.event);
    if (!chosen) return;
    setEventSearchTerm(chosen.name);
    // A saved draft knows the event's address; the review names it.
    if (!formData.linked_event_name) updateFormData('linked_event_name', chosen.name);
  }, [availableEvents, formData.event, formData.linked_event_name, updateFormData]);
  const showVenue = selectedOption === 'physical' || selectedOption === 'hybrid';
  const showLink = selectedOption === 'online' || selectedOption === 'hybrid';
  return <div className={createTournamentStyles.createSubSectionContainer}>
      <div className={createTournamentStyles.innerCreateSubSectionContainer}>
        <h3 className={createTournamentStyles.tournamentTypeH3}>{tt("ui.tournament.type.21bd", "Tournament Type")} <span className={createTournamentStyles.asteriskSpan}><FaAsterisk className={createTournamentStyles.asteriskIcon} /></span></h3>

        <div className={createTournamentStyles.threeBoxesInRowContainer}>
          {PLAY_TYPES.map(([option, key, english]) => <button type="button" key={option} aria-pressed={selectedOption === option} className={`${createTournamentStyles.oneThirdBoxContainer} ${selectedOption === option ? createTournamentStyles.activeBox : ''}`} onClick={() => handleOptionClick(option)}>
              <span className={`${createTournamentStyles.option} ${selectedOption === option ? createTournamentStyles.selected : ''}`} />
              <span className={createTournamentStyles.boxTextContainer}>
                <span className={createTournamentStyles.cardTitle}>{tt(key, english)}</span>
                <span className={createTournamentStyles.cardText}>{tt(...PLAY_TYPE_HINTS[option])}</span>
              </span>
            </button>)}
        </div>

        <div className={styles.outerVenueVirtualLinkContainer}>
          {(showLink || showVenue) && <div className={createTournamentStyles.twoInputContainer}>
            {showLink && <div className={createTournamentStyles.inputGroup}>
                <label htmlFor="virtualLink"><span className="fieldLabelRow">{tt("ui.virtual.link.7e09", "Virtual Link")} <InfoTip id="virtualLink" /></span></label>
                <input id="virtualLink" type="text" placeholder={tt("ui.paste.link.here.d7d4", "Paste link here")} className={createTournamentStyles.inputText} value={formData.virtual_link || ''} onChange={e => updateFormData('virtual_link', e.target.value)} />
              </div>}

            {showVenue && <div className={createTournamentStyles.inputGroup}>
                <label htmlFor="venue"><span className="fieldLabelRow">{tt("ui.venue.67cd", "Venue")} <InfoTip id="venue" /></span></label>
                <input id="venue" type="text" placeholder={tt("ui.enter.physical.location.da63", "Enter physical location")} className={createTournamentStyles.inputText} value={formData.tournament_location || ''} onChange={e => updateFormData('tournament_location', e.target.value)} disabled={hideLocation} />
              </div>}
          </div>}

          {showVenue && <div className={styles.hideLocationContainer}>
            {/* A switch, not a dot: on is filled and the knob moves, off is a muted track (audit L43). */}
            <input id="hideLocation" type="checkbox" role="switch" aria-checked={hideLocation} className={styles.switch} checked={hideLocation} onChange={handleHideLocationChange} />
            {/* Tied to the switch, so the words are part of the 44px target (audit 557 round 3). */}
            <label htmlFor="hideLocation" className={styles.switchLabel}><span className="fieldLabelRow">{tt("ui.hide.location.36ab", "Hide location")} <InfoTip id="hideLocation" /></span></label>
          </div>}

          <div className={styles.outerQuestionContainer}>
            <div className={styles.questionContainer}>
              <p>{tt("ui.tournament.linked.event.46c7", "Is this tournament linked to an event?")}</p>

              <div className={styles.optionContainer}>
                {['yes', 'no'].map(value => <label key={value} className={styles.optionLabel}>
                    <input type="radio" name="linkedToEvent" value={value} className={styles.optionInput} checked={isLinkedToEvent === (value === 'yes')} onChange={() => handleEventLinkChange(value)} />
                    {value === 'yes' ? tt('tChoice.yes', 'Yes') : tt('tChoice.no', 'No')}
                  </label>)}
              </div>
            </div>

            {isLinkedToEvent && <div className={styles.eventContainer}>
                <label htmlFor="selectEvent">
                  <span className="fieldLabelRow">{tt("ui.select.event.c20e", "Select Event")} <InfoTip id="selectEvent" /></span>
                </label>
                
                <div className={styles.eventSearchContainer}>
                  <input id="selectEvent" type="text" placeholder={tt("ui.search.events.7710", "Search for events...")} className={createTournamentStyles.inputText} value={eventSearchTerm} onChange={handleEventSearchChange} />
                  
                  {isLoadingEvents && <div>
                      {tt("ui.loading.events.f691", "Loading events...")}
                    </div>}
                  
                  {eventSearchTerm && !isLoadingEvents && filteredEvents.length > 0 && <div className={styles.eventResults} role="listbox">
                      {filteredEvents.map(event => <button
                          type="button"
                          key={event.id}
                          role="option"
                          aria-selected={false}
                          className={styles.eventOption}
                          onClick={() => handleEventSelect(event.id)}>
                          <span className={styles.eventName}>{event.name}</span>
                          <span className={styles.eventMeta}>
                            {/* Was the raw ISO timestamp, and below it a debug
                                line printing the database id to every organiser
                                who ever opened this. */}
                            {event.date ? formatDate(event.date) : tt('ui.dateNotSet', 'Date not set')}
                            {event.location ? ` · ${event.location}` : ''}
                          </span>
                        </button>)}
                    </div>}
                  
                  {eventSearchTerm && !isLoadingEvents && filteredEvents.length === 0 && availableEvents.length > 0 && <div>
                      {tt("ui.no.events.found.matching.105f", "No events found matching your search.")}
                    </div>}

                  {!isLoadingEvents && availableEvents.length === 0 && <p>
                      {tt('tChoice.noEventsRun', 'You do not run any event yet. Create one first, or choose No.')}
                    </p>}
                </div>
              </div>}
          </div>
        </div>
      </div>
    </div>;
};
export default CreateTournamentType;