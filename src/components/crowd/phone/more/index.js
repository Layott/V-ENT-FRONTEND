// The phone's control for each of the eight games added after the first seven.
import Bingo from './Bingo';
import CardTable from './CardTable';
import FindIt from './FindIt';
import FinishIt from './FinishIt';
import Imposter from './Imposter';
import Pairs from './Pairs';
import Predictions from './Predictions';
import ThisOrThat from './ThisOrThat';

const CONTROLS = {
  predictions: Predictions, this_or_that: ThisOrThat, finish_it: FinishIt, find_it: FindIt,
  pairs: Pairs, bingo: Bingo, imposter: Imposter, card_table: CardTable,
};

export default CONTROLS;
