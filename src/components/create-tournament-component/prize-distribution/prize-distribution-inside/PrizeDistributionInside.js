'use client';

import InfoTip from '@/components/info-tip/InfoTip';
import { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import { FaTrash, FaPlus } from "react-icons/fa6";
import { FiInfo } from "react-icons/fi";
import createTournamentStyles from '@/styles/create-tournament/create-tournament.module.css';
import styles from './prize-distribution-inside.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { PRIZE_CARDS, placesOf, toCoins as coinsFor } from '@/lib/tournamentChoices';
import { formatNumber } from '@/lib/datetime';
import usePrizeRates from '@/hooks/usePrizeRates';
import { placeLabel as placeWords } from '../../review/reviewFields';

// Reconstructs the position/prize/extras working state from the persisted
// formData.prize_distribution array so re-visiting this step (or opening a
// draft) doesn't wipe out prior entries.
const buildInitialPrizeState = formData => {
  const saved = Array.isArray(formData?.prize_distribution) ? formData.prize_distribution : [];
  const prizes = {};
  const extraBonuses = {};
  const bonusAmounts = {};
  const savedPositions = [];
  saved.forEach(entry => {
    const position = Number(entry?.position);
    if (!position) return;
    savedPositions.push(position);
    if (entry.prize !== null && entry.prize !== undefined && entry.prize !== '') {
      prizes[`prizePosition${position}`] = entry.prize;
    }
    if (entry.extras !== null && entry.extras !== undefined && entry.extras !== '') {
      extraBonuses[`extraBonus${position}`] = entry.extras;
    }
    if (entry.extras_amount) {
      bonusAmounts[`bonusAmount${position}`] = entry.extras_amount;
    }
  });
  const positions = savedPositions.length > 0 ? Array.from(new Set([1, 2, 3, ...savedPositions])).sort((a, b) => a - b) : [1, 2, 3];
  return {
    positions,
    prizes,
    extraBonuses,
    bonusAmounts
  };
};
const PrizeDistributionInside = ({
  formData = {},
  updateFormData
}) => {
  const tt = useT();
  const initial = buildInitialPrizeState(formData);
  const [selectedOption, setSelectedOption] = useState(
    String(formData?.prize_distribution_type || '').replace(/-/g, '_'));
  const [positions, setPositions] = useState(initial.positions);
  // Nobody finishes third of two, so a place past the field is neither shown nor sent (K90).
  const most = Number(placesOf(formData)) || Infinity;
  const shown = positions.filter(position => position <= most);
  // A knockout names a third only when a match is played for it.
  const noThird = formData?.bracket_type === 'single_elimination' && most > 3
    && !formData?.options?.third_place_match && !formData?.options?.every_place;
  const [prizes, setPrizes] = useState(initial.prizes);
  const [extraBonuses, setExtraBonuses] = useState(initial.extraBonuses);
  const [winnerPrize, setWinnerPrize] = useState(formData?.winner_prize ?? '');

  // Currency, the announced pool, and the bonus amounts. An organiser thinks in
  // naira or dollars; the platform pays in coins. Both are kept, and the
  // conversion shown here is a preview - the server does the arithmetic that
  // counts, from the currency and the amount, so a figure edited in the browser
  // cannot become a prize.
  const [currency, setCurrency] = useState(formData?.prize_currency || 'VC');
  const [poolTotal, setPoolTotal] = useState(formData?.prize_pool_total ?? '');
  const [bonusAmounts, setBonusAmounts] = useState(initial.bonusAmounts || {});
  const rates = usePrizeRates();

  // Whole coins, half up, as the server works them out.
  const toCoins = amount => coinsFor(amount, currency, rates);
  const symbol = {
    VC: 'VC',
    NGN: '\u20a6',
    USD: '$'
  }[currency] || '';
  const showCoins = amount => {
    const coins = toCoins(amount);
    return coins ? `${formatNumber(coins)} VC` : '0 VC';
  };
  useEffect(() => {
    const formattedPrizeDistribution = shown.map(position => ({
      position,
      // `amount` is what was typed, in `currency`. `prize` stays for older
      // drafts; the server ignores it and converts `amount` itself.
      amount: prizes[`prizePosition${position}`] || null,
      currency,
      prize: prizes[`prizePosition${position}`] || null,
      extras: extraBonuses[`extraBonus${position}`] || null,
      extras_amount: bonusAmounts[`bonusAmount${position}`] || null
    })).filter(entry => entry.amount !== null || entry.extras !== null || entry.extras_amount !== null);
    updateFormData('prize_distribution_type', selectedOption);
    updateFormData('prize_distribution', formattedPrizeDistribution);
    updateFormData('prize_currency', currency);
    updateFormData('prize_pool_total', poolTotal);
    if (selectedOption === 'winner_takes_all') {
      updateFormData('winner_prize', winnerPrize);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `shown` follows positions and most
  }, [selectedOption, prizes, extraBonuses, bonusAmounts, positions, most, winnerPrize, currency, poolTotal, updateFormData]);
  const handleOptionClick = option => {
    setSelectedOption(option);
    if (option !== 'distributed') {
      setPrizes({});
      setExtraBonuses({});
    }
    if (option !== 'winner_takes_all') {
      setWinnerPrize('');
    }
  };
  const addAnotherPosition = () => {
    setPositions(prevPositions => [...prevPositions, prevPositions.length > 0 ? Math.max(...prevPositions) + 1 : 1]);
  };
  const deletePosition = position => {
    if (position > 3) {
      setPositions(positions.filter(pos => pos !== position));
      const newPrizes = {
        ...prizes
      };
      delete newPrizes[`prizePosition${position}`];
      setPrizes(newPrizes);
      const newExtras = {
        ...extraBonuses
      };
      delete newExtras[`extraBonus${position}`];
      setExtraBonuses(newExtras);
      const newBonusAmounts = {
        ...bonusAmounts
      };
      delete newBonusAmounts[`bonusAmount${position}`];
      setBonusAmounts(newBonusAmounts);
    }
  };
  const handlePrizeChange = (position, value) => {
    setPrizes(prevPrizes => ({
      ...prevPrizes,
      [`prizePosition${position}`]: value
    }));
  };
  const handleBonusAmountChange = (position, value) => {
    setBonusAmounts(prev => ({
      ...prev,
      [`bonusAmount${position}`]: value
    }));
  };
  const handleBonusChange = (position, value) => {
    setExtraBonuses(prevExtras => ({
      ...prevExtras,
      [`extraBonus${position}`]: value
    }));
  };
  const totalPrize = shown.reduce((total, position) => total + (parseFloat(prizes[`prizePosition${position}`]) || 0), 0);
  const currencyField = <div className={createTournamentStyles.inputGroup}>
    <label htmlFor="prizeCurrency" className={createTournamentStyles.labelWithAsterisk}>
      <span className="fieldLabelRow">{tt("ui.currency.e070", "Currency")} <InfoTip id="prizeCurrency" /></span>
    </label>
    <select id="prizeCurrency" className={createTournamentStyles.inputText} value={currency} onChange={e => setCurrency(e.target.value)}>
      <option value="VC">{tt("ui.vent.coins.536d", "VENT COINS")}</option>
      <option value="NGN">{tt("ui.nigerian.naira.3a42", "Nigerian Naira")}</option>
      <option value="USD">{tt("ui.us.dollar.21c0", "US Dollar")}</option>
    </select>
  </div>;
  return <div className={createTournamentStyles.createSubSectionContainer}>
      <div className={createTournamentStyles.innerCreateSubSectionContainer}>
        <p>{tt("ui.how.should.prize.distributed.b5d6", "How should the prize be distributed between participants?")}</p>

        <div className={createTournamentStyles.threeBoxesInRowContainer}>
          {PRIZE_CARDS.map(([id, nameKey, name, hintKey, hint]) => <button type="button" key={id} aria-pressed={selectedOption === id} className={`${createTournamentStyles.oneThirdBoxContainer} ${selectedOption === id ? createTournamentStyles.activeBox : ""}`} onClick={() => handleOptionClick(id)}>
              <span className={`${createTournamentStyles.option} ${selectedOption === id ? createTournamentStyles.selected : ""}`} />
              <span className={createTournamentStyles.boxTextContainer}>
                <span className={createTournamentStyles.cardTitle}>{tt(nameKey, name)}</span>
                <span className={createTournamentStyles.cardText}>{tt(hintKey, hint)}</span>
              </span>
            </button>)}
        </div>

        {selectedOption === "distributed" && <div className={styles.distributedContainer}>
            <div className={styles.currencyRow}>
              {currencyField}

              <div className={createTournamentStyles.inputGroup}>
                <label htmlFor="prizePoolTotal" className={createTournamentStyles.labelWithAsterisk}>
                  <span className="fieldLabelRow">{tt("ui.total.prize.pool.2276", "Total prize pool")} <InfoTip id="prizePoolTotal" /></span>
                </label>
                <input id="prizePoolTotal" type="number" min="0" placeholder={tt('prize.totalIn', 'Total in {currency}').replace('{currency}', currency)} className={createTournamentStyles.inputNumber} value={poolTotal} onChange={e => setPoolTotal(e.target.value)} />
                <span className={styles.conversionHint}>{showCoins(poolTotal)}</span>
              </div>
            </div>

            <p className={createTournamentStyles.infoParagraph}>
              <span className={styles.infoSpan}>
                <FiInfo />
              </span>
              {tt("ui.enter.each.amount.c1e3", "Enter each amount in")} {currency}{tt("ui.prizes.pay.out.vent.82d9", ". Prizes pay out in VENT COINS at")}
              {' '}{rates.ngn_per_coin.toLocaleString()} {tt("ui.ngn.vc.converted.figure.9bb9", "NGN to 1 VC, and the converted figure is\n              shown under every field. A position left empty is omitted.")}
            </p>

            {shown.map(position => <div key={position} className={`${createTournamentStyles.twoInputContainer} ${styles.twoInputContainer}`}>
                <div className={createTournamentStyles.inputGroup}>
                  <label htmlFor={`prizePosition${position}`} className={createTournamentStyles.labelWithAsterisk}>
                    <span className="fieldLabelRow">{placeWords(tt, position)} <InfoTip id="prizePlace" /></span>
                  </label>
                  <input id={`prizePosition${position}`} type="number" placeholder={tt('prize.forPlace', 'Prize for place {n} in {currency}').replace('{n}', position).replace('{currency}', currency)} className={createTournamentStyles.inputNumber} value={prizes[`prizePosition${position}`] || ""} onChange={e => handlePrizeChange(position, e.target.value)} />
                  <span className={styles.conversionHint}>
                    {showCoins(prizes[`prizePosition${position}`])}
                  </span>
                </div>

                <div className={createTournamentStyles.inputGroup}>
                  <label htmlFor={`extraBonus${position}`} className={createTournamentStyles.labelWithAsterisk}>
                    <span className="fieldLabelRow">{tt("ui.extras.e.g.bonuses.5e9f", "Extras (e.g., Bonuses)")} <InfoTip id="prizeExtras" /></span>
                  </label>
                  <input id={`extraBonus${position}`} type="text" placeholder={tt("ui.what.bonus.e.g.c411", "What the bonus is, e.g. a gaming chair")} className={`${createTournamentStyles.inputText} ${styles.inputText}`} value={extraBonuses[`extraBonus${position}`] || ""} onChange={e => handleBonusChange(position, e.target.value)} />
                  {/* A bonus can be a thing ("gaming chair") and a value. The
                      value converts exactly like a prize does. */}
                  <input id={`bonusAmount${position}`} type="number" min="0" placeholder={tt('prize.bonusIn', 'Bonus value in {currency} (optional)').replace('{currency}', currency)} className={createTournamentStyles.inputNumber} value={bonusAmounts[`bonusAmount${position}`] || ""} onChange={e => handleBonusAmountChange(position, e.target.value)} />
                  <span className={styles.conversionHint}>
                    {showCoins(bonusAmounts[`bonusAmount${position}`])}
                  </span>
                </div>

                {position > 3 && <button aria-label={tt('ui.remove', 'Remove')} type="button" className={`${styles.deleteBTN}`} onClick={() => deletePosition(position)}>
                    <FaTrash className={styles.deleteIcon} />
                  </button>}
              </div>)}

            {noThird && prizes.prizePosition3 && <p className={createTournamentStyles.infoParagraph}>
                {tt('prize.noThird', 'Third place has a prize but no match is played for it. Turn on "Play a third-place match" in step 2, or play for every place.')}
              </p>}

            {Math.max(...positions) < most && <div>
              <button type="button" className={styles.addAnotherBTN} onClick={addAnotherPosition}>
                <FaPlus className={styles.plusIcon} />
                {tt('prize.addPlace', 'Add a place')}
              </button>
            </div>}
          </div>}

        {selectedOption === "winner_takes_all" && <div className={styles.winnerTakesAllContainer}>
            <div className={styles.currencyRow}>
              {currencyField}
              <div className={createTournamentStyles.inputGroup}>
                <label htmlFor="winnerPrize">{tt("ui.prize.d597", "Prize")}</label>
                <input id="winnerPrize" type="number" min="0" placeholder={tt("ui.enter.amount.prize.ea29", "Enter Amount for Prize")} className={createTournamentStyles.inputNumber} value={winnerPrize} onChange={e => setWinnerPrize(e.target.value)} />
                <span className={styles.conversionHint}>{showCoins(winnerPrize)}</span>
              </div>
            </div>
          </div>}

        {selectedOption === "no_prize" && <div className={styles.noPrizeContainer}>
            <p>{tt("ui.no.prize.will.given.d47f", "No prize will be given for this tournament.")}</p>
          </div>}

        {selectedOption === "distributed" && totalPrize > 0 && <div className={styles.totalPrizeContainer}>
            <p className={styles.totalPrizeText}>
              {tt("ui.positions.add.up.b127", "Positions add up to")}{' '}
              <span className={styles.totalPrizeAmount}>
                {currency === 'VC' ? showCoins(totalPrize) : `${symbol}${formatNumber(totalPrize)}`}
              </span>
              {currency !== 'VC' && ` (${showCoins(totalPrize)})`}
            </p>
            {/* If they announced a pool, say whether the positions match it.
                Saying it here is cheaper than an organiser finding out at
                payout that the prizes do not add up to what was advertised. */}
            {parseFloat(poolTotal) > 0 && <p className={styles.totalPrizeText}>
                {(() => {
            const diff = parseFloat(poolTotal) - totalPrize;
            if (Math.abs(diff) < 0.005) return tt('prize.poolMatches', 'That matches the pool you announced.');
            return (diff > 0
              ? tt('prize.poolLeft', '{amount} of the announced pool is still unassigned.')
              : tt('prize.poolOver', 'That is {amount} more than the pool you announced.'))
              .replace('{amount}', () => (currency === 'VC' ? showCoins(Math.abs(diff)) : `${symbol}${formatNumber(Math.abs(diff))}`));
          })()}
              </p>}
          </div>}
      </div>
    </div>;
};
PrizeDistributionInside.propTypes = {
  formData: PropTypes.shape({
    prize_distribution_type: PropTypes.string,
    prize_currency: PropTypes.string,
    prize_distribution: PropTypes.array,
    winner_prize: PropTypes.oneOfType([PropTypes.number, PropTypes.string])
  }),
  updateFormData: PropTypes.func.isRequired
};
export default PrizeDistributionInside;